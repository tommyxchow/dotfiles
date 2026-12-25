import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { host, loadMod, nested, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { div } from "../../test/fake-modules/gpui-kit.mjs";
import { theme } from "../../test/fake-modules/herdr.mjs";
import { animated, first, pieces, plain } from "./clip.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));

// A WebP of one frame, with nothing real in the picture itself.
function still(fill) {
  const picture = Buffer.concat([Buffer.from("VP8L"), Buffer.from([5, 0, 0, 0]), Buffer.alloc(6, fill)]),
    head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  head.writeUInt32LE(4 + picture.length, 4);
  return Buffer.concat([head, picture]);
}

test("still pictures become one that moves, and its last frame stays up", () => {
  const made = animated([still(1), still(2), still(3)], 640, 360, 33),
    frames = [];
  assert.equal(made.readUInt32LE(4), made.length - 8);
  for (let at = 12; at < made.length;) {
    const name = made.toString("latin1", at, at + 4),
      size = made.readUInt32LE(at + 4);
    if (name === "ANMF")
      frames.push([made.readUIntLE(at + 14, 3) + 1, made.readUIntLE(at + 17, 3) + 1, made.readUIntLE(at + 20, 3)]);
    at += 8 + size + (size & 1);
  }
  assert.deepEqual(frames, [
    [640, 360, 33],
    [640, 360, 33],
    [640, 360, 3_600_000],
  ]);
});

test("with nothing here to take a video apart it still has a frame to press, and no length", async () => {
  const dir = tempFolder("clip-"),
    video = join(dir, "a.mp4");
  writeFileSync(video, "not a video");
  const { name, seconds, width, height } = await plain(video, dir, "one");
  assert.ok(readFileSync(join(dir, name)).length);
  assert.deepEqual([seconds, width, height], [null, 1280, 720]);
});

// A video of three pieces on a page. `made` is how many of them are there, and tick() lets a piece's time go by.
async function player({ seconds = 0.8 } = {}) {
  const ran = [],
    due = [];

  const home = tempFolder("clip-home-"),
    has = (...names) => names.forEach((name) => writeFileSync(join(home, "docs-images", name), ""));
  mkdirSync(join(home, "docs-images"));
  host.reset({
    appHome: home,
    window: { platform: "macos", visible: true, active: true },
    exec: async (program, args) => {
      ran.push([program, ...args].join(" "));
      return args.includes("pieces")
        ? { code: 0, stdout: JSON.stringify({ count: 3 }), stderr: "" }
        : { code: 0, stdout: "", stderr: "" };
    },
  });
  const { Clips } = await loadMod("tc-docs/clip.js");
  const cx = {
    new: (View, props) => nested(View, props, cx),
    notify() {},
    stop_propagation() {},
    sleep: settle,
    spawn: (fn) => void fn(cx),
    timer: {
      after: (_ms, run) => {
        const one = { run };
        due.push(one);
        return { cancel: () => due.splice(due.indexOf(one), 1) };
      },
    },
  };
  const clips = new Clips(),
    clip = { seconds, sound: false, file: "/docs/a.mp4" };
  const tick = async () => {
    const now = due.splice(0);
    for (const { run } of now) run(cx);
    await settle();
  };
  return { clips, clip, cx, ran, tick, home, has };
}
const pressed = async (p) => {
  p.clips.press({ path: "docs-images/one.jpg", clip: p.clip }, p.cx);
  Object.assign(p.clips.now?.own ?? {}, { wide: 640, high: 360 });
  for (let i = 0; i < 8; i++) await settle(); // The pieces are looked for one after the other.
  return p.clips.now?.view.view;
};

test("a video plays piece after piece, and then its first frame is back", async () => {
  const p = await player(),
    view = await pressed(p);
  const seen = [];
  for (let i = 0; i < 6 && p.clips.now; i++) {
    await p.tick();
    if (p.clips.now) {
      view.render(p.cx);
      seen.push(view.at);
    }
  }
  assert.deepEqual([...new Set(seen)], [0, 1, 2]);
  assert.equal(p.clips.now, null);
});

test("a pause waits for the end of the piece, holds there, and goes on from it", async () => {
  const p = await player(),
    view = await pressed(p);
  await p.tick();
  view.toggle(p.cx);
  await p.tick();
  assert.deepEqual([view.held, view.at], [true, 0]);
  await p.tick();
  assert.equal(view.at, 0);
  view.toggle(p.cx);
  await p.tick();
  assert.deepEqual([view.held, view.at], [false, 1]);
});

test("it stops by itself where nobody sees it", async () => {
  const p = await player(),
    view = await pressed(p);
  await p.tick();
  view.render(p.cx);
  await p.tick(); // Not drawn since, as it's scrolled away.
  await p.tick();
  assert.equal(view.held, true);
});

test("one too long to play here opens in the computer's own player", async () => {
  const p = await player({ seconds: 90 });
  const { dress } = await loadMod("../shared/look.js");
  const says = (seconds) => {
    const at = { id: "a", path: "docs-images/one.jpg", wide: 640, high: 360, clip: { ...p.clip, seconds } };
    return text(p.clips.frame(dress(theme()), div(), at, () => {}));
  };
  assert.deepEqual([8, 90, null].map(says), ["0:08", "1:30 · Opens in your player", "Opens in your player"]);
  const told = [];
  host.state.notify = ({ title }) => told.push(title);
  const opened = () => p.ran.filter((line) => line.startsWith("open ")).length;
  p.clip.file = `${p.home.replaceAll("\\", "/")}/a.mp4`;
  const press = async () => {
    const was = told.length + opened();
    await pressed(p);
    for (let i = 0; i < 500 && told.length + opened() === was; i++) await new Promise((done) => setTimeout(done, 10)); // It looks on the disk first.
  };
  await press();
  assert.deepEqual([p.clips.now, opened(), told], [null, 0, ["Couldn't find a.mp4"]]);
  p.has("../a.mp4");
  await press();
  assert.deepEqual([p.clips.now, opened(), told.length], [null, 1, 1]);
});

test("a length reads as a clock does", async () => {
  const { lengthOf } = await loadMod("tc-docs/clip-size.js");
  assert.deepEqual([0, 8.2, 59.6, 605].map(lengthOf), ["0:00", "0:08", "1:00", "10:05"]);
});

test("a playlist called .mp4 opens no other file, and a video that can't be read is still one to press", async () => {
  const dir = tempFolder("clip-"),
    named = (name, bytes) => (writeFileSync(join(dir, name), bytes), join(dir, name));
  // The one they point to is a real one where there's an ffmpeg to make it, or nothing would open it anyway.
  const other = ["-f", "lavfi", "-i", "color=red:s=64x64:d=1", "-movflags", "+dash", join(dir, "other.mp4")];
  spawnSync("ffmpeg", ["-v", "error", ...other], { windowsHide: true });
  const manifest = `<?xml version="1.0"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT1S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011"><Period><AdaptationSet mimeType="video/mp4"><Representation id="0" bandwidth="1"><BaseURL>${join(dir, "other.mp4")}</BaseURL></Representation></AdaptationSet></Period></MPD>`;
  for (const [name, bytes] of [
    ["list.mp4", manifest],
    ["concat.mp4", "ffconcat version 1.0\nfile other.mp4\n"],
    ["broken.mp4", "not a video"],
  ]) {
    const found = await first(named(name, bytes), dir);
    assert.equal(found.seconds, null, name);
    assert.ok(readFileSync(join(dir, found.name)).length);
    await assert.rejects(pieces(join(dir, name), join(dir, `of-${name}`)));
  }
  await assert.rejects(first(join(dir, "gone.mp4"), dir));
});

test("a press on the line before the first piece is there changes nothing", async () => {
  const p = await player(),
    view = await pressed(p);
  view.seek(0.9, p.cx);
  assert.equal(view.at, 0);
  await p.tick();
  assert.equal(view.playing, true);
});

test("one that can be made only partway ends there", async () => {
  const p = await player();
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "" });
  p.has("one.0.webp", "one.1.webp");
  await pressed(p);
  for (let i = 0; i < 6 && p.clips.now; i++) {
    await p.tick();
    p.clips.now?.view.view.render(p.cx);
  }
  assert.equal(p.clips.now, null);
  assert.ok(!p.ran.some((line) => line.includes("a.mp4") && !line.includes("clip.mjs")));
});

test("going elsewhere before it's all made says to stop making it", async () => {
  const p = await player();
  p.asked = [];
  host.state.exec = (_program, args) => (p.asked.push(args), new Promise(() => {}));
  await pressed(p);
  p.clips.leave();
  const stop = p.asked.at(-1).at(-1);
  assert.ok(existsSync(stop));
  // Another page that plays the same one goes on.
  p.clips.press({ path: "docs-images/one.jpg", clip: p.clip }, p.cx);
  assert.notEqual(p.asked.at(-1).at(-1), stop);
  p.clips.leave();
});
