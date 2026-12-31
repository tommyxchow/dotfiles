import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { host, loadMod, nested, text } from "../../test/fake-host.mjs";
import { decodePng } from "../../settle.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { div } from "../../test/fake-modules/gpui-kit.mjs";
import { theme } from "../../test/fake-modules/herdr.mjs";
import { idNow } from "./picture-id.mjs";
import { animated, first, framesAt, pieces, plain } from "./clip.mjs";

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
  assert.deepEqual([8, 90, null].map(says), ["0:08", "1:30\u2003Opens in your player", "Opens in your player"]);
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
  const { lengthOf } = await loadMod("../shared/clip-length.js");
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

const soon = async (p, times = 4) => {
  for (let i = 0; i < times; i++) await p.tick();
};
const until = async (p, done) => {
  for (let i = 0; i < 50 && !done(); i++) (await p.tick(), await settle());
};
const tracksOf = (p) => [{ path: "docs-images/one.jpg", clip: p.clip }];

test("enlarging goes on with one that plays, and otherwise waits for a press, with nothing made", async () => {
  const p = await player(),
    view = await pressed(p);
  await p.tick();
  p.clips.ready("/docs/a.mp4", tracksOf(p), p.cx);
  await soon(p, 1);
  assert.equal(p.clips.now.view.view, view);
  p.clips.leave();
  p.ran.length = 0;
  p.clips.ready("/docs/a.mp4", tracksOf(p), p.cx);
  await soon(p, 1);
  assert.deepEqual([p.clips.shows(0), p.clips.second(), p.ran.length], [true, 0, 0]);
  p.clips.home(); // Back in its doc it's a first frame like any other.
  assert.equal(p.clips.now, null);
});

test("a comment's moment is the frame that was held, for each frame there is", async () => {
  const p = await player();
  p.has(...[0, 1, 2].flatMap((k) => [`one.${k}.webp`, `one.${k}.still.webp`]));
  p.clips.ready("/docs/a.mp4", tracksOf(p), p.cx);
  await soon(p, 1);
  const seconds = [];
  for (const second of [0.1, 0.3, 0.7]) {
    p.clips.goTo("/docs/a.mp4", second);
    await until(p, () => p.clips.second() > 0);
    const now = p.clips.second();
    p.clips.goTo("/docs/a.mp4", now);
    await soon(p);
    assert.deepEqual([p.clips.second(), p.clips.shows(now), p.clips.shows(0)], [now, true, false]);
    seconds.push(now);
  }
  assert.equal(new Set(seconds).size, 3);
});

test("a before and an after end together, and a picture beside a video stands still", async () => {
  const p = await player(),
    tracks = [{ path: "docs-images/was.png", clip: null }, ...tracksOf(p)];
  p.clips.begin("pair", tracks, p.cx);
  for (let i = 0; i < 8; i++) await settle();
  await p.tick();
  const { view, sides } = p.clips.now;
  assert.deepEqual([view.view.frames(theme(), 0).length, view.view.frames(theme(), 1).length > 0], [0, true]);
  assert.equal(sides.length, 2);
  for (let i = 0; i < 8 && p.clips.now; i++) {
    view.view.render(p.cx);
    await p.tick();
  }
  assert.equal(p.clips.now, null);
});

test("the frame a comment is on comes out of the video as large as it is, and where nothing can take it out that's an error", async () => {
  const file = join(tempFolder("clip-"), "a.mp4"),
    colors = "color=red:s=64x48:r=30:d=1[a];color=blue:s=64x48:r=30:d=1[b];[a][b]concat";
  spawnSync("ffmpeg", ["-v", "error", "-filter_complex", colors, file], { windowsHide: true });
  if (!existsSync(file)) return assert.rejects(framesAt(file, [1.5]));
  const middle = async (second) => {
    const { width, height, data } = decodePng((await framesAt(file, [second]))[0]);
    assert.deepEqual([width, height], [64, 48]);
    const [r, , b] = data.subarray(data.length >> 1);
    return r > b ? "red" : "blue";
  };
  assert.deepEqual(
    [await middle(0), await middle(1.5), await middle(2.12)],
    ["red", "blue", "blue"],
    "past its end too",
  );
  const together = await framesAt(file, [1.5, 0, 2.12, 0, 9]);
  assert.deepEqual(
    await Promise.all([1.5, 0, 2.12, 0, 9].map(async (one) => (await framesAt(file, [one]))[0])),
    together,
    "all in one go they're the same, in the order asked",
  );
  // One whose sound goes on after its picture, and one that was never closed and doesn't say how long it is.
  const long = file.replace("a.mp4", "long.mp4"),
    open = file.replace("a.mp4", "open.webm");
  const sound = ["-f", "lavfi", "-i", "sine=d=4", "-c:v", "copy", "-c:a", "aac", long];
  spawnSync("ffmpeg", ["-v", "error", "-i", file, ...sound], { windowsHide: true });
  spawnSync("ffmpeg", ["-v", "error", "-i", file, "-live", "1", "-t", "1.9", open], { windowsHide: true });
  for (const one of [long, open]) {
    const [early, late] = await framesAt(one, [0.5, 2.12]);
    assert.ok(early && late, one);
    const { data } = decodePng(late);
    assert.ok(data[data.length - 1] > data[data.length - 3], "the last one there is stands for it");
  }
  // A recording with a frame only where something moved: red shows until blue comes.
  const uneven = file.replace("a.mp4", "b.mp4");
  const only = ["-vf", "select=eq(n\\,0)+eq(n\\,30)", "-fps_mode", "vfr", uneven];
  spawnSync("ffmpeg", ["-v", "error", "-i", file, ...only], { windowsHide: true });
  assert.equal(
    await (async () => {
      const { data } = decodePng((await framesAt(uneven, [0.5]))[0]);
      const [r, , b] = data.subarray(data.length >> 1);
      return r > b ? "red" : "blue";
    })(),
    "red",
  );
});

test("a frame's name says which version of the video it is, as a comment on it is asked about", async () => {
  const dir = tempFolder("clip-"),
    file = join(dir, "a.mp4");
  writeFileSync(file, "not a video");
  assert.ok((await first(file, dir)).name.startsWith(await idNow(file)));
});

test("Comment right after Play stays on the first frame, and Play on the way to a moment plays", async () => {
  const p = await player();
  p.clips.ready("/docs/a.mp4", tracksOf(p), p.cx);
  await soon(p, 1);
  p.clips.toggle();
  p.clips.hold();
  await soon(p, 3);
  assert.deepEqual([p.clips.shows(0), p.clips.second()], [true, 0]);
  p.clips.goTo("/docs/a.mp4", 0.7);
  p.clips.toggle();
  await until(p, () => p.clips.second() > 0);
  assert.deepEqual([p.clips.now.view.view.held, p.clips.now.view.view.at], [false, 0]);
});

test("a moment asked for before the player is there is where it opens, and only in that video", async () => {
  const p = await player();
  p.clips.goTo("/docs/b.mp4", 0.3);
  p.clips.ready("/docs/a.mp4", tracksOf(p), p.cx);
  await soon(p, 1);
  assert.equal(p.clips.now.own.isResting(), true);
  p.clips.leave();
  p.clips.goTo("/docs/a.mp4", 0.3);
  p.clips.ready("/docs/a.mp4", tracksOf(p), p.cx);
  await until(p, () => p.clips.shows(0.3));
  assert.equal(p.clips.shows(0.3), true);
});

test("a pair that's enlarged goes on from the page's second, whichever copies the two have", async () => {
  const p = await player(),
    pair = (path, still) => [{ path: still }, { path, clip: p.clip }];
  p.clips.goTo("a|b", 0.3);
  p.clips.ready("a|b", pair("docs-images/one.jpg", "docs-images/s.png"), p.cx);
  await until(p, () => p.clips.shows(0.3));
  const { second, plays } = p.clips.placeIn(pair("docs-images/whole.jpg", "docs-images/s-light.png"));
  assert.deepEqual([second > 0, plays], [true, false]);
  assert.equal(p.clips.placeIn([{ path: "docs-images/one.jpg", clip: p.clip }]), null, "by itself it's another one");
  p.clips.leave();
  p.clips.goTo("a|b", 0.3, true);
  p.clips.ready("a|b", pair("docs-images/one.jpg", "docs-images/s.png"), p.cx);
  await until(p, () => p.clips.second() > 0);
  const { held, at } = p.clips.now.view.view;
  assert.deepEqual([held, at >= 1], [false, true], "one that played goes on");
});

test("the same video at another width is the same one, and Comment stops one on its way to a moment", async () => {
  const p = await player(),
    at = (wide) => [{ path: `docs-ready/0123456789abcdef-${wide}.jpg`, clip: p.clip }];
  p.clips.goTo("/docs/a.mp4", 0.7);
  p.clips.ready("/docs/a.mp4", at(960), p.cx);
  await until(p, () => p.clips.second() > 0);
  const { view } = p.clips.now;
  p.clips.ready("/docs/a.mp4", at(1280), p.cx);
  await soon(p, 1);
  assert.equal(p.clips.now.view, view);
  p.clips.leave();
  p.clips.goTo("/docs/a.mp4", 0.7, true);
  p.clips.ready("/docs/a.mp4", at(960), p.cx);
  await p.tick();
  p.clips.hold();
  await soon(p, 6);
  assert.deepEqual([p.clips.second(), p.clips.shows(0)], [0, true]);
});

test("a video that's saved again before it was played plays as it is now, also under a comment", async () => {
  const p = await player(),
    at = (id) => [{ path: `docs-ready/${id.repeat(16)}-960.jpg`, clip: p.clip }];
  p.clips.ready("/docs/a.mp4", at("1"), p.cx);
  await soon(p, 1);
  p.clips.ready("/docs/a.mp4", at("2"), p.cx, { written: true });
  await soon(p, 1);
  assert.equal(p.clips.now.own.tracks[0].base, `docs-ready/${"2".repeat(16)}`);
  // One that's paused stays for a comment that's begun right as the new one was heard of.
  p.clips.goTo("/docs/a.mp4", 0.7);
  await until(p, () => p.clips.second() > 0);
  const now = p.clips.second();
  p.clips.ready("/docs/a.mp4", at("3"), p.cx);
  p.clips.hold(true);
  await soon(p, 2);
  assert.equal(p.clips.second(), now);
});

test("a press on the line while it's on its way to a comment plays from there, and its button and Comment know", async (t) => {
  const p = await player({ seconds: 9 });
  t.after(() => p.clips.leave());
  host.state.exec = () => new Promise(() => {}); // It's still being made, and only these are there.
  p.has("one.0.webp", "one.1.webp");
  await pressed(p);
  await soon(p, 1);
  p.clips.goTo("/docs/a.mp4", 8);
  const { view } = p.clips.now.view;
  assert.equal(view.isPaused(), true);
  view.seek(0, p.cx);
  assert.deepEqual([view.goal, view.isPaused()], [null, false]);
  p.clips.hold();
  await soon(p);
  assert.deepEqual([view.held, view.at], [true, 0]);
});

// Whatever was pressed before, what a comment is written on stays: its frame and its version of the video, whatever comes meanwhile.
test("at random: the frame under a comment never moves, a paused one stands still, and nothing is left playing", async () => {
  for (let seed = 1; seed <= 60; seed++) {
    let state = seed * 7919;
    const random = (below) => ((state = (state * 48271) % 2147483647) >> 4) % below,
      p = await player({ seconds: 3 }),
      did = [],
      file = "/docs/a.mp4";
    host.state.exec = async (program, args) => {
      p.ran.push([program, ...args].join(" "));
      return { code: 0, stdout: JSON.stringify({ count: 11 }), stderr: "" };
    };
    let version = 0,
      written = false,
      on = null;
    const tracks = () => [
        { path: `docs-ready/${`${version}`.padStart(16, "0")}-${[640, 960, 1280][random(3)]}.jpg`, clip: p.clip },
      ],
      draws = () => {
        p.clips.ready(file, tracks(), p.cx, { written });
        const { own } = p.clips.now ?? {};
        own?.frames(theme(), 0);
      },
      now = () => [p.clips.second(), p.clips.frameOf(file).copy?.slice(0, 27) ?? null],
      own = () => p.clips.now?.own;
    const acts = {
      play: () => !written && own()?.toggle(),
      line: () => !written && own() && p.clips.now.view.view.seek(random(10) / 10, p.cx),
      dot: () => p.clips.goTo(file, random(30) / 10),
      saved: () => void version++,
      comment: () => {
        p.clips.hold(true);
        written = true;
        on = now();
      },
      done: () => ((written = false), (on = null)),
      time: () => {},
    };
    // What's told is what the player has, not what the page knows by then.
    const isTrue = () => {
      const { second, copy } = p.clips.frameOf(file);
      assert.equal(second, p.clips.second());
      if (second > 0) assert.ok(copy.startsWith(p.clips.now.own.tracks[0].base), `${copy}, seed ${seed}`);
      const shown = second > 0 && p.ran.filter((line) => line.includes(" pieces ")).at(-1);
      if (shown) assert.ok(shown.includes(copy.slice(0, 27)), `it plays ${shown}, seed ${seed}`);
    };
    draws();
    await p.tick();
    for (let i = 0; i < 40; i++) {
      const name = Object.keys(acts)[random(7)];
      if (written && ["dot", "play", "line"].includes(name)) continue;
      did.push(name);
      acts[name]();
      draws();
      const view = p.clips.now?.view.view,
        before = p.clips.second(),
        isStill = view?.isPaused() && (view.goal === null || (name === "line" && view.playing));
      for (let k = random(4); k > 0; k--) (await p.tick(), draws());
      isTrue();
      if (written) assert.deepEqual(now(), on, `seed ${seed}: ${did.join(" ")}`);
      if (isStill && p.clips.now?.view.view === view)
        assert.equal(p.clips.second(), before, `seed ${seed}, its button says Play: ${did.join(" ")}`);
    }
    p.clips.leave();
    await soon(p, 3);
    const stops = p.ran.filter((line) => line.includes("pieces")).length;
    assert.ok(stops <= did.length + 1);
    assert.equal(p.clips.now, null, `seed ${seed}`);
  }
});

test("one that's saved again plays as it is now, but not under a comment that's being written", async () => {
  const p = await player(),
    newer = [{ path: "docs-images/newer.jpg", clip: p.clip }],
    base = () => p.clips.now.own.tracks[0].base;
  p.clips.ready("/docs/a.mp4", tracksOf(p), p.cx);
  await soon(p, 1);
  p.clips.goTo("/docs/a.mp4", 0.7);
  await until(p, () => p.clips.second() > 0);
  p.clips.ready("/docs/a.mp4", newer, p.cx, { written: true });
  await soon(p, 1);
  assert.equal(base(), "docs-images/one");
  p.clips.ready("/docs/a.mp4", newer, p.cx);
  await soon(p, 1);
  assert.equal(base(), "docs-images/newer");
});
