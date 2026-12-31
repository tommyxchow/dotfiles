// Which of a picture's two copies a page shows. Run: node --test herdr-app/shared/doc-images.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { host, loadMod } from "../test/fake-host.mjs";
import { tempFolder } from "../test/temp-folder.mjs";

const DARK = { background: "#100f0f", foreground: "#e6e4d9" },
  LIGHT = { background: "#faf9f7", foreground: "#100f0f" };

// The start of a PNG, which is all that's read of one here, with picture.mjs's note in it.
function png(width, height, note) {
  const head = Buffer.alloc(41, 0);
  head.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  head.write("iTXt", 37, "latin1");
  return Buffer.concat([head, Buffer.from(`herdr\0\0\0\0\0${JSON.stringify(note)}`)]);
}

test("a picture shows its light copy in a light theme, and only one the script made at the same size counts", async () => {
  const root = tempFolder("doc-images-");
  mkdirSync(`${root}/docs`);
  const light = { theme: "light", panels: [] };
  for (const [name, bytes] of Object.entries({
    "both.png": png(80, 40, { panels: [] }),
    "both-light.png": png(80, 40, light),
    "alone.png": png(80, 40, { panels: [] }),
    "photo.png": png(80, 40, { panels: [] }),
    "photo-light.png": png(80, 40, { panels: [] }),
    "older.png": png(80, 40, { panels: [] }),
    "older-light.png": png(80, 60, light),
  }))
    writeFileSync(`${root}/docs/${name}`, bytes);
  host.reset({ appHome: `${root}/app` });
  const { forTheme, imageCopier } = await loadMod("../shared/doc-images.js"),
    copy = imageCopier("docs-images");
  const read = async (name) => {
    const it = await copy(`${name}.png`, `${root}/docs/plan.md`, async () => {});
    return [DARK, LIGHT].map((t) => readFileSync(`${root}/app/${forTheme(it, t).path}`));
  };
  assert.deepEqual(await read("both"), [png(80, 40, { panels: [] }), png(80, 40, light)]);
  for (const name of ["alone", "photo", "older"]) {
    const [dark, other] = await read(name);
    assert.deepEqual(other, dark, name);
  }
  assert.equal(forTheme(null, LIGHT), null);
});

test("a private window can save a picture when it cannot list old copies to tidy", async (t) => {
  const root = tempFolder("private-picture-").replaceAll("\\", "/"),
    bytes = png(80, 40, { panels: [] });
  host.reset({ appHome: `${root}/app` });
  writeFileSync(`${root}/crop.png`, bytes);
  const { imageCopier } = await loadMod("../shared/doc-images.js");
  const list = t.mock.method(fs, "readdir", () => {
    throw new TypeError("outside every granted read root");
  });
  syncBuiltinESMExports();
  try {
    const copy = await imageCopier("changed-images")(`${root}/crop.png`, "", async () => {});
    assert.deepEqual(readFileSync(`${root}/app/${copy.path}`), bytes);
  } finally {
    list.mock.restore();
    syncBuiltinESMExports();
  }
});

test("a picture says how big it is before its copy is made, and that it's slow only once it is", async () => {
  const { pictureIn, waits, sizeOf } = await loadMod("../shared/doc-images.js"),
    from = "/docs/a.md",
    size = { width: 80, height: 40 };
  const late = [],
    sleep = () => new Promise((done) => late.push(done)),
    told = [];
  let made;
  const slow = pictureIn(
    (_src, _from, _sleep, sized) => {
      sized(size);
      return new Promise((done) => (made = done));
    },
    "one.png",
    from,
    { sleep },
    (now) => told.push([now.size, now.slow]),
  );
  assert.deepEqual(told, [[size, false]]);
  late[0]();
  await new Promise(setImmediate);
  assert.deepEqual(told.at(-1), [size, true]);
  made({ path: "copy.png", size });
  assert.deepEqual(await slow, { path: "copy.png", size, slow: true }, "so its block fades as it comes");
  const quick = await pictureIn(
    async () => ({ path: "copy.png", size }),
    "two.png",
    from,
    { sleep },
    () => told.push("no"),
  );
  assert.equal(quick.slow, false);
  assert.equal(told.length, 2, "a quick one says nothing on the way");
  assert.equal(
    await pictureIn(
      () => Promise.reject(new Error("gone")),
      "three.png",
      from,
      { sleep },
      () => {},
    ),
    null,
  );
  assert.deepEqual(waits("never.png", from), { loading: true, size: null, slow: false });
  assert.equal(sizeOf("/docs/never.png"), null);
});

test("an interrupted inline picture gets one more read and late sizes cannot replace it", async () => {
  const { pictureIn } = await loadMod("../shared/doc-images.js");
  for (const cuts of [1, 2]) {
    const timers = [],
      told = [],
      never = () => new Promise(() => {}),
      cx = { sleep: never, timer: { after: (_, fn) => timers.push(fn) } };
    let reads = 0,
      late,
      result;
    const copy = async (_src, _from, _sleep, sized) => {
      if (++reads > cuts) return { path: "copy.png" };
      late ??= sized;
      return never();
    };
    pictureIn(copy, "cut.png", "/docs/a.md", cx, (now) => told.push(now)).then((one) => (result = one));
    for (let i = 0; i < cuts; i++) {
      timers.shift()?.();
      await new Promise(setImmediate);
    }
    assert.equal(reads, 2);
    assert.equal(cuts === 1 ? result?.path : result, cuts === 1 ? "copy.png" : null);
    const before = told.length;
    late({ width: 80, height: 40 });
    assert.equal(told.length, before);
  }
});

test("a picture taken again at the same width and another height has its new room before its copy is made", async () => {
  const { pictureIn } = await loadMod("../shared/doc-images.js"),
    from = "/docs/a.md",
    never = () => new Promise(() => {}),
    ask = (size, tell) =>
      pictureIn(
        async (_src, _from, _sleep, sized) => {
          sized(size);
          return { path: "copy.png", size };
        },
        "again.png",
        from,
        { sleep: never },
        tell,
      );
  const told = [];
  globalThis.tcPictureSizes.set("/docs/again.png", { width: 400, height: 100 }); // From the last time it was read.
  await ask({ width: 400, height: 900 }, (now) => told.push(now.size.height));
  assert.deepEqual(told, [900]);
  globalThis.tcPictureSizes.clear();
});

test("a video on another computer is never looked at, since that would sign in there", async () => {
  const asked = [];
  host.reset({
    appHome: tempFolder("doc-images-"),
    exec: async (_program, args) => {
      asked.push(args.at(-2));
      return { code: 0, stdout: JSON.stringify({ name: "a.jpg", seconds: 9, width: 64, height: 48 }), stderr: "" };
    },
  });
  const { imageCopier } = await loadMod("../shared/doc-images.js"),
    copy = imageCopier("docs-images");
  const at = (src) => copy(src, "C:/docs/plan.md", async () => {});
  assert.equal(await at("//host/share/x.mp4"), null);
  assert.deepEqual(asked, []);
  assert.deepEqual(await at("x.mp4"), {
    path: "docs-images/a.jpg",
    size: { width: 64, height: 48 },
    clip: { seconds: 9, file: "C:/docs/x.mp4" },
  });
  assert.deepEqual(asked, ["C:/docs/x.mp4"]);
});

test("a picture over the 8 MB Herdr can write is copied by a program, and shows", async () => {
  const root = tempFolder("doc-images-").replaceAll("\\", "/"),
    bytes = Buffer.concat([png(3840, 2160, {}), Buffer.alloc(8 << 20)]),
    asked = [];
  writeFileSync(`${root}/large.png`, bytes);
  host.reset({
    appHome: `${root}/app`,
    exec: async (_program, args) => {
      asked.push(args.slice(1));
      writeFileSync(args[3], readFileSync(args[2]));
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  const { imageCopier } = await loadMod("../shared/doc-images.js"),
    it = await imageCopier("docs-images")("large.png", `${root}/plan.md`, async () => {});
  assert.deepEqual(asked, [["copy", `${root}/large.png`, `${root}/app/${it.path}`]]);
  assert.equal(readFileSync(`${root}/app/${it.path}`).length, bytes.length);
});

test("a picture in a Linux behind Windows that's too large to hand over is copied by a program in Windows", async () => {
  const root = tempFolder("doc-images-").replaceAll("\\", "/"),
    asked = [];
  host.reset({
    appHome: root,
    settings: { wsl: "Tux" },
    exec: async () => ({ code: 1, stdout: "", stderr: "it prints too much" }),
    run: async (_starter, args) => {
      const file = args.at(-1).replaceAll("\\", "/"),
        { args: its } = JSON.parse(readFileSync(file, "utf8"));
      asked.push(its.slice(1));
      const stdout = JSON.stringify({ name: "a-b.png", size: { width: 3840, height: 2160 } });
      writeFileSync(`${file}.out`, JSON.stringify({ code: 0, stdout, stderr: "" }));
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  const { imageCopier } = await loadMod("../shared/doc-images.js"),
    it = await imageCopier("docs-images")("large.png", "/home/me/plan.md", async () => {});
  assert.deepEqual(it, { path: "docs-images/a-b.png", size: { width: 3840, height: 2160 } });
  const [[what, from, to]] = asked;
  assert.deepEqual([what, from], ["copy", "//wsl.localhost/Tux/home/me/large.png"]);
  assert.match(to, /docs-images\/\w+-\*\.png$/);
});
