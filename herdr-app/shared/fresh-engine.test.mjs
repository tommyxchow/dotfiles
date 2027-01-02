import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { host, loadMod } from "../test/fake-host.mjs";

const { tendEngine, restartWindow, reloadSafely } = await loadMod("../shared/fresh-engine.js");
const { ranOut } = await loadMod("../shared/engine.js");
const { write } = await loadMod("../shared/one-read.js");
const { joinBoxes } = await loadMod("../shared/one-box.js");
const { KeepTyping } = await loadMod("../shared/keep-typing.js");

// Herdr refuses the 1025th thing waited for, and `waits` is what our panels wait for already.
let waits = 160;
const quiet = async (program) => ({
  code: 0,
  stdout: program === "node" ? "saved" : program === "herdr-app" ? '{"overlays":["tc-notice"]}' : "60",
  stderr: "",
});
const initial = { ...globalThis.tcEngine };
function fresh() {
  const all = globalThis.tcEngine;
  for (const key of Object.keys(all)) delete all[key];
  Object.assign(all, initial, { held: [], started: 0 });
  waits = 160;
}
beforeEach(fresh);
test("every panel input registers and releases the keyboard, even when it keeps no draft", () => {
  const root = new URL("../mods/", import.meta.url);
  const missing = [];
  for (const path of globSync("**/*.js", { cwd: root })) {
    const source = readFileSync(new URL(path.replaceAll("\\", "/"), root), "utf8");
    const calls = source.replaceAll(/\s/g, "");
    for (const match of source.matchAll(/\b(InputState|TextareaState|EditorState)\.new\(/g)) {
      const name = /([\w.]+)\s*=\s*$/.exec(source.slice(0, match.index))?.[1];
      const tracked =
        match[1] === "EditorState"
          ? calls.includes(`this.edit.focus(${name})`) && calls.includes(`this.edit.blur(${name})`)
          : (calls.includes(`keeps.on(${name},`) || calls.includes(`typing(${name},`)) &&
            calls.includes(`keeps.off(${name})`);
      if (!tracked) missing.push(`${path}: ${name}`);
    }
  }
  assert.deepEqual(missing, []);
});

for (const [mod, field, close] of [
  ["tc-files", "find"],
  ["tc-changes", "focusInput"],
  ["tc-ask", "input"],
  ["tc-ask", "input", true],
])
  test(`${mod} holds a restart until its temporary input ${close ? "closes without blurring" : "loses focus"}`, async (t) => {
    const { starts } = windowWith(t);
    host.state.window.active = true;
    const { default: Panel } = await loadMod(`${mod}/main.js`);
    const panel = new Panel();
    const context = {
      notify() {},
      bind_keys() {},
      focus_handle: () => ({}),
      spawn() {},
      timer: { after() {}, every() {} },
    };
    panel.refresh = () => {};
    panel.init({ bare: true }, context);
    const input = field === "find" ? panel.find.input : panel[field];
    input.focus();
    input.listeners.focus({}, context);
    await tendEngine(cx, 1_000_000);
    input.set_value("reconnect");
    await tendEngine(cx, 1_100_000);
    assert.deepEqual(starts, []);
    if (close) panel.close();
    else {
      input.blur();
      input.listeners.blur({}, context);
    }
    await tendEngine(cx, 1_200_000);
    await tendEngine(cx, 1_204_000);
    assert.equal(starts.length, 1);
  });
const cx = {
  sleep: async () => {},
  timer: {
    after: () => {
      if (waits >= 1024) throw new Error("exceeded the per-runtime outstanding host task limit of 1024");
      waits++;
      return { cancel: () => waits-- };
    },
  },
};

// Each new engine knows only what was written to disk by the one before it.
function windowWith(t, free = 76) {
  const disk = {},
    starts = [],
    notices = [],
    errors = globalThis.tcErrors,
    before = errors.by;
  const saved = globalThis.tcClearing;
  errors.by = new Map();
  globalThis.tcClearing = { left: 180, over: true };
  const state = { disk, starts, notices, free, exec: quiet, errors: errors.by, time: Date.now() };
  t.mock.method(Date, "now", () => state.time);
  t.mock.method(globalThis, "ArrayBuffer", function (size) {
    if (size > (state.free - globalThis.tcEngine.held.length * 4) * 2 ** 20) throw Error("out of memory");
  });
  host.reset({
    window: { active: false, platform: "windows" },
    notify: (notice) => notices.push(notice),
    exec: (...args) => state.exec(...args),
    readTextFile: async (path) => disk[path.split("/").at(-1)] ?? null,
    writeTextFile: async (path, text) => {
      disk[path.split("/").at(-1)] = text;
      if (path.endsWith("/tc-side/engine.json")) starts.push(JSON.parse(text).at);
    },
  });
  for (const disks of Object.values(globalThis[Symbol.for("tc.words.disk")] ?? {})) disks.clear();
  localStorage.flush = async () => {};
  t.after(() => {
    errors.by = before;
    globalThis.tcClearing = saved;
    host.reset();
  });
  return state;
}

test("the installer sees the last clearing and which panels can read new code in this engine", async (t) => {
  const { disk } = windowWith(t);
  const previous = globalThis.tcPieces;
  t.after(() => (globalThis.tcPieces = previous));
  globalThis.tcPieces = { of: { "tc-side": {}, "tc-docs": {} } };
  globalThis.tcClearing = { left: 146, clearedAt: 990_000 };
  await tendEngine(cx, 1_000_000);
  const { keptMB, clearedAt, panels } = JSON.parse(disk["panel-engine.json"]);
  assert.deepEqual({ keptMB, clearedAt, panels }, { keptMB: 146, clearedAt: 990_000, panels: ["tc-side", "tc-docs"] });
});

test("the first minute leaves the engine alone, even after a failed clearing or an install", async (t) => {
  const { disk, starts } = windowWith(t);
  const now = (globalThis.tcEngine.started = 1_000_000);
  globalThis.tcClearing = { left: 150 };
  await tendEngine(cx, now + 4000);
  globalThis.tcClearing.over = true;
  await tendEngine(cx, now + 8000);
  disk["panel-engine-ask.json"] = JSON.stringify({ id: globalThis.tcEngine.id, at: now + 59000 });
  await tendEngine(cx, now + 59999);
  assert.deepEqual(starts, []);
  await tendEngine(cx, now + 60000);
  assert.deepEqual(starts, [now + 60000]);
});

test("a minute of quiet from startup counts before an ordinary installer request expires", async (t) => {
  const { disk, starts } = windowWith(t);
  const now = (globalThis.tcEngine.started = 1_000_000);
  globalThis.tcClearing = { left: 100 };
  host.state.window.active = true;
  await tendEngine(cx, now + 2000);
  disk["panel-engine-ask.json"] = JSON.stringify({ id: globalThis.tcEngine.id, at: now + 60_000 });
  await tendEngine(cx, now + 62_000);
  assert.deepEqual(starts, [now + 62_000]);
});

test("HQ knows when pressure is waiting for input to stop", async (t) => {
  const state = windowWith(t, 32);
  globalThis.tcClearing = { left: 140 };
  host.state.window.active = true;
  state.exec = async (program) => (program === "powershell" ? { code: 0, stdout: "0" } : quiet(program));
  await tendEngine(cx, 1_000_000);
  await tendEngine(cx, 1_004_000);
  assert.match([...state.errors.values()][0].says, /^Panel memory .*waiting for input to stop\. Hold installs/);
  assert.deepEqual(state.starts, []);
  assert.equal(state.notices.length, 0);
});

test("HQ knows when an empty focused box is holding a restart", async (t) => {
  const state = windowWith(t, 32),
    typing = globalThis[Symbol.for("tc.typing")];
  t.after(() => delete typing.search);
  typing.search = { box: { input: { value: () => "" }, pane: null } };
  await tendEngine(cx, 1_000_000);
  await tendEngine(cx, 1_004_000);
  assert.match([...state.errors.values()][0].says, /waiting for a text box to lose focus\. Hold installs/);
  assert.deepEqual(state.starts, []);
});

test("a pressure warning cannot silence the restart limit, including after two requested swaps", async (t) => {
  const { starts, disk, errors } = windowWith(t);
  const now = 1_000_000;
  globalThis.tcClearing = { left: 100 };
  for (const ms of [0, 60000]) {
    fresh();
    globalThis.tcEngine.id = `at-${ms}`;
    disk["panel-engine-ask.json"] = JSON.stringify({ at: now + ms, id: globalThis.tcEngine.id });
    await tendEngine(cx, now + ms);
  }
  fresh();
  globalThis.tcClearing.over = true;
  host.state.shared["tc.changes.sending"] = { folder: Date.now() };
  for (const ms of [120000, 122000]) await tendEngine(cx, now + ms);
  assert.equal(errors.size, 1);
  host.state.shared = {};
  for (const ms of [124000, 126000]) await tendEngine(cx, now + ms);
  assert.deepEqual(starts, [now, now + 60000]);
  assert.equal(errors.size, 2);
  const limit = [...errors.values()].find((error) => /restart limit/i.test(error.says));
  assert.equal(limit?.count, 1);
});

for (const bad of ["{", "null", '{"starts":42}', '{"starts":["later"]}', "read failed"])
  test(`unreadable restart history stays intact and leaves a reason: ${bad}`, async (t) => {
    const { disk, starts } = windowWith(t);
    disk["engine.json"] = bad;
    if (bad === "read failed") {
      const read = host.state.readTextFile;
      host.state.readTextFile = async (path) => {
        if (path.endsWith("/engine.json")) throw Error("cannot read");
        return read(path);
      };
    }
    await tendEngine(cx, 1_000_000);
    assert.deepEqual(starts, []);
    assert.equal(disk["engine.json"], bad);
    assert.equal(JSON.parse(disk["panel-engine.json"] ?? "{}").reasons?.at(-1).why, "marker unreadable");
  });

test("a request that expires while reading the restart marker cannot replace the engine", async (t) => {
  const state = windowWith(t),
    { disk, starts } = state;
  const now = 1_000_000;
  disk["panel-engine-ask.json"] = JSON.stringify({ id: globalThis.tcEngine.id, at: now - 44_000 });
  const read = host.state.readTextFile;
  host.state.readTextFile = async (path) => {
    if (path.endsWith("/engine.json")) state.time += 1000;
    return read(path);
  };
  await tendEngine(cx, now);
  assert.deepEqual(starts, []);
  assert.equal(JSON.parse(disk["panel-engine.json"]).reasons.at(-1).why, "expired request");
});

test("a torn installer request cannot silence pressure checks", async (t) => {
  const { disk, starts } = windowWith(t);
  disk["panel-engine-ask.json"] = "{";
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(starts, [1_000_000]);
});

test("a quiet engine stays put below 150 MB and starts at 150 MB after a clearing", async (t) => {
  const { starts } = windowWith(t, 80);
  globalThis.tcClearing = { left: 149 };
  await tendEngine(cx, 1_000_000);
  globalThis.tcClearing.left = 150;
  await tendEngine(cx, 1_002_000);
  assert.deepEqual(starts, [1_002_000]);
});

test("the disk helper must see the exact stamp at the right key", async (t) => {
  const state = windowWith(t);
  let caughtUp = false;
  state.exec = async (program, args) => {
    if (program !== "node") return quiet(program);
    const exact = host.state.shared["tc.engine.saved"];
    const shared = { other: exact, "tc.engine.saved": caughtUp ? exact : exact + "0" };
    let stdout = "";
    runInNewContext(args[1], {
      process: { argv: ["node", ...args.slice(2)] },
      require: () => ({ readFileSync: () => JSON.stringify(shared) }),
      setTimeout() {},
      console: { log: (text) => (stdout = text) },
    });
    return { code: 0, stdout };
  };
  for (const offset of [0, 2000]) {
    const now = 1_000_000 + offset;
    caughtUp = offset > 0;
    await tendEngine(cx, now);
    assert.deepEqual(state.starts, offset ? [now] : []);
  }
});

test("future requests and restarts do not count after the clock moves back", async (t) => {
  const { disk, starts } = windowWith(t);
  const now = 1_000_000;
  globalThis.tcClearing = { left: 100 };
  disk["panel-engine-ask.json"] = JSON.stringify({ at: now + 1, id: globalThis.tcEngine.id });
  await tendEngine(cx, now);
  assert.deepEqual(starts, []);
  delete disk["panel-engine-ask.json"];
  disk["engine.json"] = JSON.stringify({ at: now + 30000, starts: [now + 10000, now + 30000] });
  globalThis.tcClearing.left = 150;
  await tendEngine(cx, now + 2000);
  assert.deepEqual(starts, [now + 2000]);
  assert.deepEqual(JSON.parse(disk["engine.json"]).starts, starts);
});

test("only two emergency starts in a rolling ten minutes, even across engines and installer requests", async (t) => {
  const { disk, starts, errors } = windowWith(t);
  const first = Date.parse("2027-01-01T07:26:56.506Z");
  disk["engine.json"] = JSON.stringify({ at: Date.parse("2027-01-01T07:20:53.575Z") });
  for (const ms of [0, 60_000, 120_000, 240_000, 599_999, 600_000]) {
    fresh();
    globalThis.tcEngine.id = `engine-${ms}`;
    if (ms === 240_000) disk["panel-engine-ask.json"] = JSON.stringify({ id: globalThis.tcEngine.id, at: first + ms });
    await tendEngine(cx, first + ms);
    if (ms === 60_000) assert.equal(errors.size, 0);
  }
  assert.deepEqual(
    starts.map((at) => at - first),
    [0, 60_000, 600_000],
  );
  assert.equal(errors.size, 1);
  assert.match([...errors.values()][0].trace.join(" "), /engine-599999/);
});

test("a slow disk check cannot let a third start through less than ten minutes after the first", async (t) => {
  const state = windowWith(t);
  const first = 1_000_000;
  state.exec = async (program) => {
    if (program === "node" && state.time === first) state.time += 2000;
    return quiet(program);
  };
  for (const elapsed of [0, 70_000, 600_000]) {
    fresh();
    state.time = first + elapsed;
    await tendEngine(cx, state.time);
  }
  assert.equal(state.starts.length, 2);
  assert.deepEqual(state.starts, [first + 2000, first + 70_000]);
});

for (const saved of [false, true])
  test(`under 16 MB saves every box and warns once without an automatic restart, save confirmed: ${saved}`, async (t) => {
    const { starts, notices, errors, disk } = windowWith(t, 15);
    const tried = [];
    const boxes = [saved, true].map((ok, i) => ({
      input: { value: () => "unfinished" },
      keepsNow: () => (tried.push(i), ok),
    }));
    boxes.forEach(joinBoxes);
    const now = (globalThis.tcEngine.started = 1_000_000);
    disk["panel-engine-ask.json"] = JSON.stringify({ at: now, id: globalThis.tcEngine.id });
    await tendEngine(cx, now);
    assert.deepEqual([...new Set(tried)], [0, 1]);
    assert.equal(notices.length, 1);
    assert.equal(JSON.parse(disk["panel-engine.json"]).exhausted, true);
    await tendEngine(cx, now + 2000);
    await tendEngine(cx, now + 61000);
    assert.deepEqual(starts, []);
    assert.deepEqual(host.ran, []);
    assert.equal(notices.length, 1);
    assert.equal(errors.size, 1);
    const [error] = errors.values();
    assert.equal(error.count, 1);
    for (const text of [error.says, notices[0].body]) {
      assert.match(text, /close.*open/i);
      assert.match(text, saved ? /drafts were saved/i : /copy/i);
      assert.doesNotMatch(text, /unfinished/);
    }
  });

test("at exactly 16 MB a failed clearing can still swap after startup", async (t) => {
  const { starts } = windowWith(t, 16);
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(starts, [1_000_000]);
});

test("an exhausted engine cannot confirm drafts when local storage fails", async (t) => {
  const { notices, errors } = windowWith(t, 15);
  localStorage.flush = async () => {
    throw Error("disk full");
  };
  await tendEngine(cx, 1_000_000);
  assert.match(notices[0].body, /couldn’t be confirmed/);
  assert.match([...errors.values()][0].says, /couldn’t be confirmed/);
});

test("under 16 MB saves now even while an earlier check waits for input", async (t) => {
  const state = windowWith(t);
  const started = Promise.withResolvers(),
    ready = Promise.withResolvers(),
    confirmed = Promise.withResolvers();
  let checks = 0;
  host.state.window.active = true;
  state.exec = async (program) => {
    if (program === "powershell") {
      started.resolve();
      await ready.promise;
    }
    if (program === "node" && ++checks === 1) await confirmed.promise;
    return quiet(program);
  };
  await tendEngine(cx, 1_000_000);
  const checking = tendEngine(cx, 1_004_000);
  await started.promise;
  state.free = 15;
  let saved = false;
  const box = { input: { value: () => "a note" }, keepsNow: () => (saved = true) };
  joinBoxes(box);
  const warning = tendEngine(cx, 1_006_000);
  try {
    assert.ok(saved, "save before the earlier input check returns");
    ready.resolve();
    await checking;
  } finally {
    ready.resolve();
    confirmed.resolve();
    await Promise.all([checking, warning]);
  }
  assert.equal(state.notices.length, 1);
  assert.equal(state.errors.size, 1);
  assert.deepEqual(state.starts, []);
});

test("falling under 16 MB while checking the disk warns and blocks the handoff on that look", async (t) => {
  const state = windowWith(t);
  state.exec = async (program) => {
    if (program === "node") state.free = 15;
    return quiet(program);
  };
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(state.starts, []);
  assert.equal(state.notices.length, 1);
  assert.equal(JSON.parse(state.disk["panel-engine.json"]).exhausted, true);
});

test("a second save during the same check cannot confirm newer words with the first save's stamp", async (t) => {
  const state = windowWith(t);
  let saved;
  state.exec = async (program) => {
    if (program !== "node") return quiet(program);
    const stamp = host.state.shared["tc.engine.saved"];
    if (!saved) {
      saved = stamp;
      state.free = 15;
      write("tc.docs.answers", { draft: "last letter" });
    }
    return { code: 0, stdout: saved === stamp ? "saved" : "" };
  };
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(state.starts, []);
  assert.match(state.notices[0].body, /couldn’t be confirmed/);
});

test("the installer has room at 150 MB and only an emergency overrides the ten-minute wait", async (t) => {
  const state = windowWith(t),
    now = 1_000_000;
  state.disk["engine.json"] = JSON.stringify({ at: now - 360_000 });
  for (const [left, free, blocked] of [
    [150, 76, false],
    [171, 76, true],
    [150, 39, true],
    [150, 16, true],
  ]) {
    globalThis.tcClearing = { left };
    state.free = free;
    await tendEngine(cx, now + left);
    assert.equal(JSON.parse(state.disk["panel-engine.json"]).tight, blocked);
    assert.equal(state.starts.length, 0);
  }
  globalThis.tcClearing.over = true;
  await tendEngine(cx, now + 5000);
  assert.equal(state.starts.length, 1);
  assert.equal(globalThis.tcEngine.held.length, 0, "there is no room for an extra buffer");
  assert.equal(globalThis.tcEngine.ownAt, state.starts[0], "the departing engine can still identify the handoff");
});

test("retrying the sidebar reloads Home too, so wait for input, sends and a confirmed save", async (t) => {
  const state = windowWith(t, 130);
  globalThis.tcClearing = { left: 122 };
  host.state.window.active = true;
  let saved = true,
    idle = 0,
    attempts = 0;
  state.exec = async (program) => {
    if (program === "node") return { code: 0, stdout: saved ? "saved" : "" };
    if (program === "herdr-app") return quiet(program);
    return { code: 0, stdout: String(idle) };
  };
  const check = () => reloadSafely(cx, () => attempts++);
  await check();
  idle = 60;
  saved = false;
  await check();
  saved = true;
  state.free = 90;
  await check();
  state.free = 130;
  globalThis.tcClearing.left = 150;
  await check();
  globalThis.tcClearing.left = 122;
  host.state.shared["tc.changes.sending"] = { folder: Date.now() };
  await check();
  delete host.state.shared["tc.changes.sending"];
  await reloadSafely(
    { ...cx, sleep: async () => write("tc.docs.answers", { draft: "one more key" }) },
    () => attempts++,
  );
  assert.equal(attempts, 0);
  await check();
  assert.equal(attempts, 1);
  assert.deepEqual(state.starts, []);
});

for (const [reason, interrupt] of Object.entries({
  "a send begins": () => (host.state.shared["tc.changes.sending"] = { folder: Date.now() }),
  "the pointer moves": () => (globalThis.window = { mouse_position: () => ({ x: 1, y: 2 }) }),
  "focus changes": () => (host.state.window.active = true),
  "another check takes over": (engine) => (engine.busy = Date.now() + 1),
  "the window starts over": (engine) => (engine.restarting = true),
  "the engine hands off": (engine) => (engine.ownAt = Date.now()),
  "memory runs out": () => ranOut(),
  "clearing fails": () => (globalThis.tcClearing.over = true),
}))
  test(`no sidebar reload when ${reason} during the disk check`, async (t) => {
    windowWith(t, 130);
    globalThis.tcClearing = { left: 122 };
    t.after(() => delete globalThis.window);
    let attempts = 0,
      checked = false;
    await reloadSafely(
      {
        ...cx,
        sleep: async () => {
          checked = true;
          interrupt(globalThis.tcEngine);
        },
      },
      () => attempts++,
    );
    assert.ok(checked);
    assert.equal(attempts, 0);
  });

for (const [reason, block] of Object.entries({
  "a disk check in progress": (engine) => (engine.busy = Date.now()),
  "an older engine": (engine) => delete engine.sound,
  "an active Mac window": () => Object.assign(host.state.window, { platform: "macos", active: true }),
}))
  test(`no sidebar reload or disk check with ${reason}`, async (t) => {
    windowWith(t, 130);
    globalThis.tcClearing = { left: 122 };
    block(globalThis.tcEngine);
    let attempts = 0;
    await reloadSafely({ ...cx, sleep: async () => assert.fail("started a disk check") }, () => attempts++);
    assert.equal(attempts, 0);
  });

test("a swap that never arrives keeps reporting before the installer gives up", async (t) => {
  const { disk, starts } = windowWith(t),
    now = 1_000_000;
  await tendEngine(cx, now);
  await tendEngine(cx, now + 30000);
  assert.equal(JSON.parse(disk["panel-engine.json"]).checked, now + 30000);
  assert.equal(starts.length, 1);
});

for (const [reason, interrupt] of Object.entries({
  "focused search": () => {
    globalThis[Symbol.for("tc.typing")].search = { box: { input: { value: () => "something" }, pane: null } };
  },
  "focused empty box": () => {
    globalThis[Symbol.for("tc.typing")].search = { box: { input: { value: () => "" }, pane: null } };
  },
  overlay: (state) => {
    state.overlay = '{"overlays":["tc-search"]}';
  },
  "unknown overlays": (state) => {
    state.overlay = "";
  },
  "unconfirmed save": (state) => {
    state.kept = false;
  },
  "shared write": () => write("tc.docs.answers", { draft: "one more key" }),
  send: () => {
    host.state.shared["tc.changes.sending"] = { folder: Date.now() };
  },
  answer: () => {
    host.state.shared["tc.docs.answers"] = { a: { sending: Date.now() } };
  },
  "Fix it": () => {
    host.state.shared["tc.failures"] = { a: { state: "going", at: Date.now() } };
  },
  pointer: (state) => {
    state.x++;
  },
  "window focus": () => {
    host.state.window.active = false;
  },
  drag: () => {
    globalThis.tcBeside = { up: true };
  },
  scroll: () => {
    globalThis.tcSlides.scrolledAt = Date.now();
  },
  slide: () => {
    globalThis.tcSlides.until = Date.now() + 300;
  },
  "failed draw": () => ranOut(),
}))
  test(`even an emergency waits for ${reason} during the disk check`, async (t) => {
    const state = windowWith(t),
      now = 1_000_000;
    const box = { input: { value: () => "a draft" }, keepsNow: () => state.kept };
    joinBoxes(box);
    host.state.window.active = true;
    state.kept = true;
    state.x = 0;
    globalThis.window = { mouse_position: () => ({ x: state.x }) };
    t.after(() => {
      delete globalThis.window;
      delete globalThis[Symbol.for("tc.typing")].search;
      delete globalThis.tcBeside;
      Object.assign(globalThis.tcSlides, { until: 0, scrolledAt: 0 });
    });
    let checked = false;
    state.exec = async (program) => {
      if (program === "node") {
        checked = true;
        interrupt(state);
      }
      if (program === "herdr-app" && state.overlay != null) return { code: 0, stdout: state.overlay };
      return quiet(program);
    };
    await tendEngine(cx, now);
    await tendEngine(cx, now + 3000);
    assert.ok(checked, "reached the disk check");
    assert.equal(state.starts.length, 0);
    assert.equal(globalThis.tcEngine.held.length, 0);
  });

test("the Mac waits for another window, then a focused box or an overlay still holds the refresh", async (t) => {
  const state = windowWith(t),
    now = 1_000_000;
  const typing = globalThis[Symbol.for("tc.typing")];
  t.after(() => delete typing.search);
  host.state.window = { active: true, platform: "macos" };
  await tendEngine(cx, now);
  await tendEngine(cx, now + 5000);
  assert.equal(state.starts.length, 0);
  host.state.window.active = false;
  typing.search = { box: { input: { value: () => "words" }, pane: "another" } };
  await tendEngine(cx, now + 10000);
  assert.equal(state.starts.length, 0);
  delete typing.search;
  state.exec = async (program) =>
    program === "herdr-app" ? { code: 0, stdout: '{"overlays":["menu"]}' } : quiet(program);
  await tendEngine(cx, now + 15000);
  assert.equal(state.starts.length, 0);
  state.exec = quiet;
  await tendEngine(cx, now + 20000);
  assert.equal(state.starts.length, 1);
});

for (const error of ['tc-side: Null"null"', { message: "out of memory" }])
  test(`a reported draw failure stops the swap even without overlays: ${JSON.stringify(error)}`, async (t) => {
    const state = windowWith(t);
    state.exec = async (program) =>
      program === "herdr-app" ? { code: 0, stdout: JSON.stringify({ overlays: [], errors: [error] }) } : quiet(program);
    await tendEngine(cx, 1_000_000);
    state.exec = quiet;
    await tendEngine(cx, 1_060_000);
    assert.deepEqual(state.starts, []);
    assert.ok(JSON.parse(state.disk["panel-engine.json"]).exhausted);
    assert.equal(state.notices.length, 1);
  });

test("a stationary press during the last overlay check stops the swap", async (t) => {
  const state = windowWith(t);
  host.state.window.active = true;
  let held = false;
  state.exec = async (program) => {
    if (program === "herdr-app") held = true;
    return held && program === "powershell" ? { code: 0, stdout: "0" } : quiet(program);
  };
  await tendEngine(cx, 1_000_000);
  await tendEngine(cx, 1_004_000);
  assert.ok(held);
  assert.deepEqual(state.starts, []);
});

test("returning to the keyboard during a disk check never starts an unsaved warning", async (t) => {
  const state = windowWith(t),
    now = 1_000_000;
  host.state.window.active = true;
  let pressed = false;
  state.exec = async (program) => {
    if (program === "node") pressed = true;
    if (pressed && program === "powershell") return { code: 0, stdout: "0" };
    return quiet(program);
  };
  for (const ms of [0, 4000, 35000, 39000]) await tendEngine(cx, now + ms);
  assert.ok(pressed);
  assert.equal(state.notices.length, 0);
  assert.equal(state.starts.length, 0);
});

for (const button of [false, true])
  test(`${button ? "the restart button" : "a swap"} waits for local storage and checks for a last key afterward`, async (t) => {
    const state = windowWith(t);
    if (button) ranOut();
    const start = () => (button ? restartWindow(cx) : tendEngine(cx, (state.time += 2000)));
    const starts = () => state.starts.length + host.ran.length;
    const typing = globalThis[Symbol.for("tc.typing")];
    t.after(() => delete typing.search);
    localStorage.flush = async () => {
      throw Error("disk full");
    };
    await start();
    assert.equal(starts(), 0, "a refused flush must block the restart");
    localStorage.flush = async () => {
      await Promise.resolve();
      typing.search = { box: { input: { value: () => "last key" }, pane: null } };
    };
    await start();
    assert.ok(typing.search);
    assert.equal(starts(), 0, "typing began during the flush");
    delete typing.search;
    localStorage.flush = async () => write("tc.docs.answers", { draft: "later" });
    await start();
    assert.equal(starts(), 0, "the disk check was for an older draft");
    localStorage.flush = async () => {};
    await start();
    assert.equal(starts(), 1);
  });

for (const when of ["before saving", "after the flush"])
  test(`a refused save ${when} ends that restart attempt even if the next answer would be yes`, async (t) => {
    const { starts } = windowWith(t);
    let stage = "before saving",
      refused = false;
    const box = {
      input: { value: () => "draft" },
      keepsNow() {
        if (refused || stage !== when) return true;
        refused = true;
        return false;
      },
    };
    joinBoxes(box);
    localStorage.flush = async () => {
      stage = "after the flush";
    };
    await tendEngine(cx, 1_000_000);
    assert.ok(refused);
    assert.deepEqual(starts, []);
    await tendEngine(cx, 1_002_000);
    assert.deepEqual(starts, [1_002_000]);
  });

test("a letter found saved during the flush still invalidates the earlier draft check", async (t) => {
  const { starts } = windowWith(t);
  const { WordNet, heard } = await loadMod("../shared/word-net.js");
  const net = new WordNet("tc-side", { has: () => true, kept: () => ["one more"] });
  let words = "";
  const input = { value: () => words };
  net.on(input, { place: () => "note", had: () => "", isOpen: () => true });
  localStorage.flush = async () => {
    if (words) return;
    words = "one more";
    heard(input);
  };
  await tendEngine(cx, 1_000_000);
  assert.equal(words, "one more");
  assert.deepEqual(starts, [], "the draft changed during the flush");
  await tendEngine(cx, 1_002_000);
  assert.deepEqual(starts, [1_002_000]);
});

for (const button of [false, true])
  test(`${button ? "the button" : "a swap"} waits a stable second after a cancellation in another panel`, async (t) => {
    const state = windowWith(t);
    const { WordNet, heard, lets } = await loadMod("../shared/word-net.js");
    const net = new WordNet("tc-docs", { has: () => true, kept: () => [] });
    let words = "",
      open = true;
    const input = { value: () => words };
    net.on(input, { place: () => "note", had: () => "", isOpen: () => open });
    words = "don't send";
    heard(input);
    net.writes();
    open = false;
    await new Promise(setImmediate);
    assert.equal(JSON.parse(localStorage.getItem(net.key))[0].words, words);
    let elapsed = 0,
      canceled = false;
    const owner = {
      ...cx,
      async sleep(ms) {
        elapsed += ms;
        state.time += ms;
        if (elapsed >= 500 && !canceled) {
          canceled = true;
          lets(input);
          net.writes();
        }
      },
    };
    if (button) ranOut();
    const start = () => (button ? restartWindow(owner) : tendEngine(owner, state.time));
    await start();
    assert.equal(state.starts.length + host.ran.length, 0, "the other panel changed its list");
    assert.equal(localStorage.getItem(net.key), undefined);
    elapsed = 0;
    await start();
    assert.equal(state.starts.length + host.ran.length, 1);
    assert.ok(elapsed >= 1000);
  });

for (const action of ["Docs", "Changes", "Cancel draft", "Discard", "Use disk"])
  test(`${action}: a fresh Undo holds both restarts for a minute`, async (t) => {
    const state = windowWith(t);
    const words = "a long comment I typed";
    const c = { id: "c1", on: { kind: "text" }, text: words };
    if (action === "Docs") {
      const { keepComments, undoRows } = await loadMod("../shared/doc-comments.js");
      const doc = { key: "d" },
        owner = {};
      keepComments(doc, { list: [c] });
      keepComments(doc, { list: [] }, { owner, rows: [{ comment: c }] });
      assert.equal(undoRows(owner)[0].comment.text, words);
    } else if (action === "Changes" || action === "Cancel draft") {
      const { default: Changes } = await loadMod("tc-changes/main.js");
      const panel = Object.assign(new Changes(), {
        removed: [],
        pending: () => [c],
        commentsKey: () => "file",
        setPending() {},
        written: () => c,
        clearSelection() {},
        settleDraft() {},
      });
      if (action === "Cancel draft") panel.cancelBox(cx);
      else panel.removeComment(c.id, "list", { notify() {} });
      assert.equal(panel.removed[0].c.text, words);
    } else {
      const { Editing } = await loadMod("tc-files/editing.js");
      const edit = Object.assign(Object.create(Editing.prototype), {
        panel: { letOldGo() {} },
        now: { code: { value: () => words, focus() {} }, base: "", theirs: "other", dirty: true, thrown: [] },
        put() {},
        renew() {},
      });
      if (action === "Discard") edit.discard(cx);
      else edit.settle("disk", cx);
      assert.equal(edit.now.thrown[0].text, words);
    }
    state.time += 59_999;
    await tendEngine(cx, state.time);
    assert.deepEqual(state.starts, []);
    ranOut();
    await restartWindow(cx);
    assert.deepEqual(host.ran, []);
    state.time++;
    await restartWindow(cx);
    assert.equal(host.ran.length, 1);
  });

for (const button of [true, false])
  test(`Undo offered during the disk check stops ${button ? "the restart button" : "a swap"}`, async (t) => {
    const state = windowWith(t);
    const { offeredUndo } = await loadMod("../shared/undo-time.js");
    if (button) ranOut();
    const start = () => (button ? restartWindow(cx) : tendEngine(cx, state.time));
    localStorage.flush = async () => offeredUndo();
    await start();
    assert.equal(host.ran.length + state.starts.length, 0);
    localStorage.flush = async () => {};
    state.time += 60_000;
    await start();
    assert.equal(host.ran.length + state.starts.length, 1);
  });

test("a closed panel with no boxes left still has to confirm removal of its last draft", async (t) => {
  const { starts } = windowWith(t);
  const { WordNet, heard, lets } = await loadMod("../shared/word-net.js");
  const net = new WordNet("tc-docs", { has: () => true, kept: () => [] });
  const input = { value: () => "canceled" };
  net.on(input, { place: () => "note", had: () => "", isOpen: () => true });
  heard(input);
  await new Promise(setImmediate);
  assert.equal(JSON.parse(localStorage.getItem(net.key))[0].words, "canceled");
  const removal = Promise.withResolvers();
  localStorage.flush = () => removal.promise;
  lets(input);
  net.list[0].input = null; // The panel closed and Herdr released its input.
  net.looks();
  assert.equal(net.list.length, 0);
  assert.equal(localStorage.getItem(net.key), undefined);
  localStorage.flush = async () => {}; // The sidebar can only confirm its own writes.
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(starts, []);
  removal.resolve();
  await new Promise(setImmediate);
  await tendEngine(cx, 1_002_000);
  assert.deepEqual(starts, [1_002_000]);
});

for (const action of ["automatic", "button", "warning"])
  test(`${action}: another panel's local copy alone cannot confirm a closed draft`, async (t) => {
    const { starts, notices } = windowWith(t);
    const { WordNet, heard } = await loadMod("../shared/word-net.js");
    const net = new WordNet("tc-docs", { has: () => true, kept: () => [] });
    const written = Promise.withResolvers();
    localStorage.flush = () => written.promise;
    let words = "",
      open = true;
    const input = { value: () => words };
    net.on(input, { place: () => "note", had: () => "", isOpen: () => open, isDone: () => !open });
    words = "one more";
    heard(input);
    open = false;
    net.writes();
    assert.equal(JSON.parse(localStorage.getItem(net.key))[0].words, words);
    localStorage.flush = async () => {};
    if (action !== "automatic") ranOut();
    const start = (now) => (action === "button" ? restartWindow(cx) : tendEngine(cx, now));
    await start(1_000_000);
    assert.deepEqual(starts, []);
    assert.deepEqual(host.ran, []);
    if (action === "warning") {
      assert.match(notices[0].body, /couldn’t be confirmed/);
      written.resolve();
      return;
    }
    if (action === "automatic") {
      globalThis.tcClearing = { left: 150 };
      for (const ms of [2000, 32_000, 62_000]) await start(1_000_000 + ms);
      assert.equal(notices.length, 0);
      assert.deepEqual(starts, []);
      globalThis.tcClearing = { left: 171 };
      for (const ms of [64_000, 66_000, 100_000]) await start(1_000_000 + ms);
      assert.equal(notices.length, 1);
      assert.equal(notices[0].level, "info");
      assert.match(notices[0].title, /Docs/);
      assert.deepEqual(starts, []);
    }
    written.resolve();
    await new Promise(setImmediate);
    await start(1_102_000);
    assert.equal(starts.length + host.ran.length, 1);
    assert.equal(globalThis.tcEngine.reminder, undefined, "the reminder ends with the confirmed save");
  });

test("the last save check and the handoff have no gap for another write", async (t) => {
  const state = windowWith(t);
  let flushed = false;
  localStorage.flush = async () => {
    flushed = true;
  };
  const box = {
    input: { value: () => "draft" },
    keepsNow() {
      if (flushed) queueMicrotask(() => write("tc.docs.answers", { draft: "later" }));
      return true;
    },
  };
  joinBoxes(box);
  const save = host.state.writeTextFile;
  let later;
  host.state.writeTextFile = async (path, ...args) => {
    if (path.endsWith("/tc-side/engine.json")) later = host.state.shared["tc.docs.answers"];
    return save(path, ...args);
  };
  await tendEngine(cx, 1_000_000);
  assert.equal(state.starts.length, 1);
  assert.equal(later, undefined);
  assert.equal(host.state.shared["tc.docs.answers"].draft, "later");
});

test("a temporary box taking the next key during a panel reload holds the restart too", async (t) => {
  const { starts } = windowWith(t);
  const keeps = new KeepTyping("search");
  t.after(() => delete globalThis[Symbol.for("tc.typing")].search);
  const left = { kind: "lines", pane: null, at: Date.now(), wrote: "" };
  keeps.standIn(left, { words: "", caret: { start: 0, end: 0 } }, true);
  assert.ok(keeps.has({ left }));
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(starts, []);
  keeps.forget(left.input);
  await tendEngine(cx, 1_002_000);
  assert.deepEqual(starts, [1_002_000]);
});

test("the restart button brings the new window back to its snapped position once", async (t) => {
  const state = windowWith(t);
  ranOut();
  const calls = [];
  state.exec = async (program, args) => {
    if (!args.some((arg) => arg.endsWith("window-place.ps1"))) return quiet(program);
    calls.push(args.at(-1));
    return { code: 0, stdout: "1,0,1918,2159,0\r\n" };
  };
  await restartWindow(cx);
  assert.deepEqual(
    host.ran.map(([name]) => name),
    ["app.restart"],
  );
  assert.deepEqual(calls, ["read"]);
  const { restoreWindow } = await loadMod("../shared/fresh-engine.js");
  await restoreWindow();
  await restoreWindow();
  assert.deepEqual(calls, ["read", "1,0,1918,2159,0"]);
});

test("a failed window measurement is reported and leaves the guarded restart available", async (t) => {
  const state = windowWith(t);
  ranOut();
  const log = t.mock.method(console, "log", () => {});
  state.exec = async (program) => (program === "powershell.exe" ? { code: 1, stdout: "", stderr: "" } : quiet(program));
  await restartWindow(cx);
  assert.deepEqual(
    host.ran.map(([name]) => name),
    ["app.restart"],
  );
  assert.equal(localStorage.store.size, 0);
  assert.ok(log.mock.calls.some(({ arguments: [message] }) => /couldn't read.*window/i.test(message)));
});

test("a send during placement capture cancels the restart and its placement", async (t) => {
  const state = windowWith(t);
  ranOut();
  state.exec = async (program, args) => {
    if (!args.some((arg) => arg.endsWith("window-place.ps1"))) return quiet(program);
    host.state.shared["tc.changes.sending"] = { folder: Date.now() };
    return { code: 0, stdout: "22,4,1280,614,1" };
  };
  await restartWindow(cx);
  assert.deepEqual(host.ran, []);
  assert.equal(localStorage.store.size, 0);
});

test("a later launch ignores old placement and a Mac restart uses native placement", async (t) => {
  const state = windowWith(t);
  ranOut();
  const calls = [];
  state.exec = async (program, args) => {
    if (!args.some((arg) => arg.endsWith("window-place.ps1"))) return quiet(program);
    calls.push(args.at(-1));
    return { code: 0, stdout: "22,4,1280,614,1" };
  };
  await restartWindow(cx);
  assert.deepEqual(calls, ["read"]);
  const { restoreWindow } = await loadMod("../shared/fresh-engine.js");
  state.time += 60_000;
  await restoreWindow();
  host.state.window.platform = "macos";
  await restartWindow(cx);
  await restoreWindow();
  assert.deepEqual(calls, ["read"]);
  assert.deepEqual(
    host.ran.map(([name]) => name),
    ["app.restart", "app.restart"],
  );
});

test("the restart button waits for the keyboard to leave even a saved or empty box", async (t) => {
  const state = windowWith(t);
  ranOut();
  const typing = globalThis[Symbol.for("tc.typing")];
  let words = "still typing";
  const box = { input: { value: () => words }, pane: null };
  typing.search = { box };
  t.after(() => delete typing.search);
  await restartWindow(cx);
  assert.deepEqual(host.ran, []);
  words = "";
  await restartWindow(cx);
  assert.deepEqual(host.ran, []);
  delete typing.search;
  state.exec = async (program) => (program === "node" ? { code: 0, stdout: "" } : quiet(program));
  await restartWindow(cx);
  assert.deepEqual(host.ran, []);
  assert.equal(state.notices.length, 3);
  state.exec = quiet;
  await restartWindow(cx);
  assert.deepEqual(
    host.ran.map(([name]) => name),
    ["app.restart"],
  );
  assert.equal(state.notices.length, 3);
});

test("a send blocks the restart button before saving or during the last check", async (t) => {
  const state = windowWith(t);
  ranOut();
  const send = () => (host.state.shared["tc.changes.sending"] = { folder: Date.now() });
  send();
  let disk = 0;
  state.exec = async (program) => {
    if (program === "node") disk++;
    if (program === "herdr-app") send();
    return quiet(program);
  };
  await restartWindow(cx);
  assert.equal(disk, 0);
  assert.equal(host.ran.length, 0);
  host.state.shared = {};
  await restartWindow(cx);
  assert.equal(disk, 1);
  assert.equal(host.ran.length, 0);
});

test("a held button on Windows counts as input even if the pointer hasn't moved", async (t) => {
  const state = windowWith(t);
  host.state.window.active = true;
  let button = false;
  state.exec = async (program, args) => {
    if (program === "powershell" && /GetAsyncKeyState\(\$button\) -lt 0/.test(args.at(-1))) {
      button = true;
      return { code: 0, stdout: "0" };
    }
    return quiet(program);
  };
  await tendEngine(cx, 1_000_000);
  await tendEngine(cx, 1_004_000);
  assert.ok(button);
  assert.equal(state.starts.length, 0);
});

for (const activity of ["pointer", "input", "text box", "active Mac", "Files editor", "scroll", "drag", "send", "Undo"])
  test(`ten minutes of ${activity} cannot hide a closed panel that still needs to save`, async (t) => {
    const state = windowWith(t);
    host.state.window.active = true;
    const { WordNet, heard } = await loadMod("../shared/word-net.js");
    const { stays } = await loadMod("../shared/notices.js");
    const net = new WordNet("tc-docs", { has: () => true, kept: () => [] });
    let open = true,
      words = "";
    const input = { value: () => words };
    const pending = Promise.withResolvers();
    localStorage.flush = () => pending.promise;
    net.on(input, { place: () => "note", had: () => "", isOpen: () => open, isDone: () => !open });
    words = "only in Docs";
    heard(input);
    open = false;
    net.writes();
    localStorage.flush = async () => {};
    let x = 0;
    globalThis.window = { mouse_position: () => ({ x: activity === "pointer" ? x++ : 0 }) };
    t.after(() => {
      delete globalThis.window;
      delete globalThis.tcBeside;
      globalThis.tcSlides.scrolledAt = 0;
    });
    const typing = globalThis[Symbol.for("tc.typing")];
    t.after(() => delete typing.search);
    if (activity === "active Mac") host.state.window.platform = "macos";
    if (activity === "Files editor") {
      const files = typing["tc-files"];
      typing["tc-files"] = { box: { input: { value: () => "code" }, pane: null } };
      t.after(() => (files ? (typing["tc-files"] = files) : delete typing["tc-files"]));
      joinBoxes({ input: { value: () => "code" }, keepsNow: () => false });
    }
    state.exec = async (program) => (program === "powershell" ? { code: 0, stdout: "0" } : quiet(program));
    for (let ms = 0; ms < 600_000; ms += 2000) {
      if (ms === 4000 && activity === "text box") typing.search = { box: { input: { value: () => "find" } } };
      const active = ms % 20_000 === 0;
      if (activity === "scroll") globalThis.tcSlides.scrolledAt = active ? Date.now() : 0;
      if (activity === "drag") globalThis.tcBeside = { up: active };
      if (activity === "send") host.state.shared["tc.changes.sending"] = active ? { folder: Date.now() } : {};
      if (activity === "Undo") globalThis.tcEngine.undoAt = active ? Date.now() : 0;
      await tendEngine(cx, 1_000_000 + ms);
      assert.equal(state.notices.length, ms < 30_000 ? 0 : 1, `after ${ms} ms`);
    }
    assert.equal(state.notices[0].level, "info");
    assert.match(state.notices[0].title, /Open Docs/);
    assert.ok(stays(state.notices[0]));
    assert.deepEqual(state.starts, []);
    pending.resolve();
    await new Promise(setImmediate);
    await tendEngine(cx, 1_600_000);
    assert.ok(!stays(state.notices[0]));
  });

test("a busy Files editor waits for blur before warning about its own write", async (t) => {
  const { notices, starts } = windowWith(t);
  const { isInBox } = await loadMod("../shared/keep-typing.js");
  const files = new KeepTyping("tc-files");
  const input = { value: () => "code" };
  files.on(input, () => false);
  t.after(() => files.forget(input));
  const edit = { input, keepsNow: () => false };
  joinBoxes(edit);
  assert.ok(isInBox());
  globalThis.tcEngine.started = 940_000;
  for (const ms of [-60_000, -30_000, 0, 30_000, 60_000]) await tendEngine(cx, 1_000_000 + ms);
  assert.deepEqual(notices, []);
  files.off(input);
  await tendEngine(cx, 1_062_000);
  assert.deepEqual(notices, []);
  await tendEngine(cx, 1_092_000);
  assert.equal(notices[0].level, "error");
  assert.deepEqual(starts, []);
  edit.keepsNow = () => true;
  await tendEngine(cx, 1_094_000);
  assert.deepEqual(starts, [1_094_000]);
});

test("a reminder follows the panel that still needs to save, even after a failed write", async (t) => {
  const state = windowWith(t);
  const { WordNet, heard } = await loadMod("../shared/word-net.js");
  const { stays } = await loadMod("../shared/notices.js");
  const pending = (mod) => {
    const net = new WordNet(mod, { has: () => true, kept: () => [] });
    const flush = Promise.withResolvers();
    localStorage.flush = () => flush.promise;
    let open = true;
    const input = { value: () => mod };
    net.on(input, { place: () => "note", had: () => "", isOpen: () => open, isDone: () => !open });
    heard(input);
    open = false;
    net.writes();
    localStorage.flush = async () => {};
    return flush;
  };
  const edit = { input: { value: () => "code" }, keepsNow: () => false };
  joinBoxes(edit);
  await tendEngine(cx, 900_000);
  await tendEngine(cx, 930_000);
  assert.equal(state.notices.shift().level, "error");
  edit.keepsNow = () => true;
  const docs = pending("tc-docs");
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(state.notices, [], "the Docs save has its own 30 seconds");
  await tendEngine(cx, 1_030_000);
  assert.match(state.notices[0].title, /Open Docs/);
  const changes = pending("tc-changes");
  docs.resolve();
  await new Promise(setImmediate);
  await tendEngine(cx, 1_032_000);
  assert.ok(!stays(state.notices[0]));
  await tendEngine(cx, 1_062_000);
  assert.equal(state.notices.length, 2);
  assert.match(state.notices[1].title, /Open Changes/);
  changes.resolve();
  await new Promise(setImmediate);
  await tendEngine(cx, 1_064_000);
  assert.deepEqual(state.starts, [1_064_000]);
});

for (const over of [false, true])
  test(`an engine already full after ${over ? "a failed clearing" : "a pressure restart"} stops the cycle and tells HQ once`, async (t) => {
    const { starts, errors } = windowWith(t);
    globalThis.tcClearing = { left: 152, over };
    const first = 1_000_000;
    await tendEngine(cx, first);
    fresh();
    globalThis.tcClearing = { left: 152 };
    // The new engine can report the beginning of the same check, just before the marker's timestamp.
    Object.assign(globalThis.tcEngine, { id: "replacement", started: first + (over ? 500 : -1) });
    for (let ms = 2000; ms <= 3_600_000; ms += 2000) await tendEngine(cx, first + ms);
    assert.deepEqual(starts, [first]);
    assert.equal(errors.size, 1);
    const [error] = errors.values();
    assert.match(error.says, /already full/i);
    assert.equal(error.count, 1);
    globalThis.tcClearing = { left: 100 };
    await tendEngine(cx, first + 3_602_000);
    globalThis.tcClearing.left = 152;
    await tendEngine(cx, first + 3_604_000);
    assert.deepEqual(starts, [first, first + 3_604_000]);
  });

for (const reason of ["installer", "low memory", "failed clearing", "task limit"])
  test(`a full replacement still allows a safe restart for ${reason}`, async (t) => {
    const { starts, disk } = windowWith(t);
    const first = 1_000_000;
    globalThis.tcClearing = { left: 152 };
    await tendEngine(cx, first);
    fresh();
    Object.assign(globalThis.tcEngine, { id: "replacement", started: first + 500 });
    await tendEngine(cx, first + 2000);
    assert.equal(JSON.parse(disk["panel-engine.json"]).tight, false);
    const at = first + 600_000;
    if (reason === "installer") disk["panel-engine-ask.json"] = JSON.stringify({ id: "replacement", at });
    if (reason === "low memory") globalThis.tcClearing.left = 175;
    if (reason === "failed clearing") globalThis.tcClearing.over = true;
    if (reason === "task limit") waits = 980;
    await tendEngine(cx, at);
    assert.deepEqual(starts, [first, at]);
  });

test("only one ordinary pressure restart an hour even through an install and a first clearing at 148 MB", async (t) => {
  const { starts, disk } = windowWith(t);
  const first = 1_000_000;
  globalThis.tcClearing = { left: 152 };
  await tendEngine(cx, first);
  for (const ms of [2000, 602_000, 1_202_000]) {
    fresh();
    Object.assign(globalThis.tcEngine, { id: `next-${ms}`, started: first + ms });
    globalThis.tcClearing = { left: 148 };
    await tendEngine(cx, first + ms);
    globalThis.tcClearing.left = 152;
    if (ms === 602_000)
      disk["panel-engine-ask.json"] = JSON.stringify({ id: globalThis.tcEngine.id, at: first + ms + 60_000 });
    await tendEngine(cx, first + ms + 60_000);
  }
  await tendEngine(cx, first + 3_599_999);
  assert.deepEqual(starts, [first, first + 662_000]);
  await tendEngine(cx, first + 3_600_000);
  assert.deepEqual(starts, [first, first + 662_000, first + 3_600_000]);
});

test("typing during a failed disk read resets the warning clock", async (t) => {
  const state = windowWith(t);
  host.state.window.active = true;
  for (const ms of [0, 4000, 34000, 38000, 67999, 68000]) {
    let key = false;
    state.exec = async (program) => {
      if (program === "node") {
        key = ms === 34000;
        return { code: 1, stdout: "" };
      }
      if (program === "powershell" && key) return { code: 0, stdout: "0" };
      return quiet(program);
    };
    await tendEngine(cx, 1_000_000 + ms);
    assert.equal(state.notices.length, ms < 68000 ? 0 : 1);
  }
});

test("a failed disk check pauses and warns once even when the helper cannot start", async (t) => {
  const state = windowWith(t);
  state.exec = async () => {
    throw Error("helper unavailable");
  };
  for (const ms of [0, 29_999, 30_000, 32_000]) {
    await tendEngine(cx, 1_000_000 + ms);
    assert.equal(state.notices.length, ms < 30_000 ? 0 : 1);
  }
  assert.equal(state.starts.length, 0);
  assert.equal(JSON.parse(state.disk["panel-engine.json"]).reasons.at(-1).why, "save");
});

test("the last 90 seconds of waits reach disk before and with a refresh, without the words", async (t) => {
  const { disk } = windowWith(t),
    now = 1_000_000;
  const typing = globalThis[Symbol.for("tc.typing")];
  t.after(() => delete typing.search);
  typing.search = { box: { input: { value: () => "secret text" }, pane: null } };
  for (let ms = 0; ms <= 100000; ms += 2000) await tendEngine(cx, now + ms);
  const { reasons, checked } = JSON.parse(disk["panel-engine.json"]);
  assert.equal(reasons[0].at, checked - 90000);
  assert.equal(reasons.at(-1).why, "text box");
  delete typing.search;
  await tendEngine(cx, now + 102000);
  const marker = JSON.parse(disk["engine.json"]);
  assert.equal(marker.reasons[0].at, now + 12000);
  assert.equal(marker.reasons.at(-2).why, "text box");
  assert.equal(marker.reasons.at(-1).why, "failed clearing");
  assert.doesNotMatch(JSON.stringify(disk), /secret text/);
});

test("Changes refuses a restart while a canceled draft would still come back", async (t) => {
  const { starts, notices } = windowWith(t);
  const { default: Changes } = await loadMod("tc-changes/main.js");
  const key = "comments:c:/x#drafts";
  host.state.shared[key] = [{ id: "d1", words: "canceled words", on: {} }];
  const panel = Object.assign(new Changes(), { unkept: [], keepDraft() {}, draftsKey: () => key });
  Object.defineProperty(panel, "input", { value: { value: () => "" } });
  joinBoxes(panel);
  host.refuseShared = (name) => {
    if (name === key) throw Error("save refused");
  };
  t.after(() => delete host.refuseShared);
  panel.setDraftOf("d1", null);
  await tendEngine(cx, 1_000_000);
  await tendEngine(cx, 1_030_000);
  assert.deepEqual(starts, []);
  assert.equal(notices.length, 1, "an unconfirmed removal is a pending save");
  delete host.refuseShared;
  await tendEngine(cx, 1_032_000);
  assert.equal(host.state.shared[key], null);
  assert.deepEqual(starts, [1_032_000]);
});

test("clearing a comment while its save is refused waits for the empty draft", async (t) => {
  const { starts } = windowWith(t);
  const { Comments } = await loadMod("tc-docs/comments.js");
  const { parseDoc } = await loadMod("tc-docs/docs.js");
  const doc = { ...parseDoc("p.md", "# Page\n\nWords.\n"), key: "~/p.md", path: "/fake/home/p.md", hash: "p" };
  const page = new Comments();
  t.after(() => {
    delete host.refuseShared;
    delete globalThis.tcComments;
  });
  const type = (text) => {
    page.input.text = text;
    page.input.listeners.change({}, { notify() {}, timer: { after() {} } });
  };
  page.ready(doc);
  page.open(doc, 0);
  type("first");
  page.keep();
  const drafts = () => host.state.shared["tc.docs.comments"][doc.key]?.drafts ?? [];
  assert.equal(drafts()[0].text, "first");
  host.refuseShared = (key) => {
    if (key === "tc.docs.comments") throw Error("save refused");
  };
  assert.throws(() => type(""), /save refused/);
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(starts, []);
  assert.equal(drafts()[0].text, "first");
  delete host.refuseShared;
  await tendEngine(cx, 1_002_000);
  assert.ok(!drafts().some(({ text }) => text));
  assert.deepEqual(starts, [1_002_000]);
});

test("a failed Files draft write blocks the restart after the file closes, until a retry lands", async (t) => {
  const { starts } = windowWith(t);
  const { slow } = await import("../test/fake-modules/fs-at-once.mjs");
  const { Editing } = await loadMod("tc-files/editing.js");
  const { take, letGo } = await loadMod("tc-files/drafts.js");
  const edit = new Editing({}),
    abs = "/fake/shop/left.js";
  edit.now = { file: { abs, path: "left.js" }, code: { value: () => "new" }, base: "old", thrown: [] };
  take(abs, edit.me);
  const save = host.state.writeTextFile;
  let refused = true,
    draft;
  const fail = async () => {
    throw Error("disk full");
  };
  slow.write = fail;
  t.after(() => {
    slow.write = null;
    letGo(abs, edit.me);
  });
  host.state.writeTextFile = async (path, value, previous) => {
    if (!path.includes("/unsaved-edits/")) return save(path, value, previous);
    if (refused) return fail();
    draft = JSON.parse(value);
  };
  await tendEngine(cx, 1_000_000);
  await new Promise(setImmediate);
  assert.deepEqual(starts, []);
  edit.now = null;
  letGo(abs, edit.me);
  await tendEngine(cx, 1_002_000);
  await new Promise(setImmediate);
  assert.deepEqual(starts, []);
  refused = false;
  await tendEngine(cx, 1_004_000);
  await new Promise(setImmediate);
  assert.deepEqual(starts, []);
  assert.equal(draft.path, abs);
  assert.equal(draft.text, "new");
  await tendEngine(cx, 1_006_000);
  assert.deepEqual(starts, [1_006_000]);
});

test("a late Files edit needs its own write even if the previous write finishes", async (t) => {
  const { starts } = windowWith(t);
  const { Editing } = await loadMod("tc-files/editing.js");
  const { take, letGo } = await loadMod("tc-files/drafts.js");
  const edit = new Editing({}),
    abs = "/fake/shop/total.js";
  let text = "1";
  edit.now = { file: { abs, path: "total.js" }, code: { value: () => text }, base: "0", thrown: [] };
  take(abs, edit.me);
  t.after(() => letGo(abs, edit.me));
  const save = host.state.writeTextFile;
  let sent = Promise.withResolvers();
  const written = [];
  host.state.writeTextFile = async (path, value, previous) => {
    if (!path.includes("/unsaved-edits/")) return save(path, value, previous);
    const done = Promise.withResolvers();
    sent.resolve(done.resolve);
    await done.promise;
    written.push(JSON.parse(value).text);
  };
  await tendEngine(cx, 1_000_000);
  assert.deepEqual(starts, []);
  const finish = await sent.promise;
  text += "2";
  sent = Promise.withResolvers();
  finish();
  await new Promise(setImmediate);
  await tendEngine(cx, 1_002_000);
  assert.deepEqual(written, ["1"]);
  assert.deepEqual(starts, []);
  (await sent.promise)();
  await new Promise(setImmediate);
  await tendEngine(cx, 1_004_000);
  assert.deepEqual(written, ["1", "12"]);
  assert.deepEqual(starts, [1_004_000]);
});

test("six minutes after a fresh start the sidebar waits for a pause and saved words, even for --now", async (t) => {
  const state = windowWith(t, 65),
    now = 800_000,
    all = globalThis.tcEngine;
  host.state.window.active = true;
  const request = JSON.stringify({ id: all.id, at: now });
  state.disk["engine.json"] = JSON.stringify({ at: now - 360_000 });
  state.disk["panel-engine-ask.json"] = request;
  let canSave = false,
    onDisk = false,
    seconds = 0;
  state.exec = async (program) => {
    if (program === "node" && !onDisk) return { code: 0, stdout: "" };
    return program === "powershell" ? { code: 0, stdout: `${seconds}` } : quiet(program);
  };
  const box = { input: { value: () => "half a note" }, keepsNow: () => canSave };
  joinBoxes(box);
  await tendEngine(cx, now);
  assert.equal(state.starts.length, 0, "no swap during a press");
  seconds = 3;
  await tendEngine(cx, now + 4000);
  assert.equal(state.starts.length, 0, "a pending file draft");
  canSave = true;
  await tendEngine(cx, now + 6000);
  assert.equal(state.starts.length, 0, "the shared file has not caught up");
  onDisk = true;
  seconds = 2;
  await tendEngine(cx, now + 8000);
  assert.equal(state.starts.length, 0, "still typing");
  assert.equal(all.held.length, 0);
  seconds = 3;
  delete state.disk["panel-engine-ask.json"];
  await tendEngine(cx, now + 10000);
  assert.equal(state.starts.length, 1, "an engine that stopped clearing cannot wait ten minutes");
  assert.ok(state.free - all.held.length * 4 >= 36, "leave room for draws");
  all.held.length = 0;
  state.free = 1;
  state.disk["panel-engine-ask.json"] = request;
  await tendEngine(cx, now + 12000);
  assert.equal(state.starts.length, 1, "even a fresh request cannot swap a spent engine");
});

for (const [left, pause] of [
  [150, 60_000],
  [170, 60_000],
  [171, 3000],
])
  test(`at ${left} MB the pointer and both keyboard checks require ${pause} ms of quiet`, async (t) => {
    const state = windowWith(t);
    globalThis.tcClearing = { left };
    host.state.window.active = true;
    let still = pause / 1000,
      interrupt = false;
    state.exec = async (program) => {
      if (program === "node" && interrupt) still--;
      return program === "powershell" ? { code: 0, stdout: String(still) } : quiet(program);
    };
    const at = 1_000_000 + pause;
    await tendEngine(cx, 1_000_000);
    await tendEngine(cx, at - 1);
    assert.deepEqual(state.starts, [], "pointer moved too recently");
    still--;
    await tendEngine(cx, at);
    assert.deepEqual(state.starts, [], "last key too recent");
    still++;
    interrupt = true;
    await tendEngine(cx, at + 2000);
    assert.deepEqual(state.starts, [], "last key while checking disk");
    interrupt = false;
    still = pause / 1000;
    await tendEngine(cx, at + 4000);
    assert.deepEqual(state.starts, [at + 4000]);
  });

test("a press that begins during the disk check cancels a requested refresh", async (t) => {
  const state = windowWith(t),
    now = 1_000_000;
  host.state.window.active = true;
  globalThis.tcClearing = { left: 100 };
  state.disk["panel-engine-ask.json"] = JSON.stringify({ id: globalThis.tcEngine.id, at: now + 60_000 });
  let pressed = false;
  state.exec = async (program) => {
    if (program === "node") pressed = true;
    if (program === "powershell") return { code: 0, stdout: pressed ? "0" : "60" };
    return quiet(program);
  };
  await tendEngine(cx, now);
  await tendEngine(cx, now + 60_000);
  assert.ok(pressed);
  assert.equal(state.starts.length, 0);
  assert.equal(globalThis.tcEngine.held.length, 0);
});

test("HQ hears once when clearing failed and continuous input prevents a safe refresh", async (t) => {
  const state = windowWith(t);
  host.state.window.active = true;
  state.exec = async () => ({ code: 0, stdout: "0" });
  for (const now of [1_000_000, 1_004_000, 1_030_000, 1_060_000]) await tendEngine(cx, now);
  assert.equal(state.errors.size, 1);
  const [one] = state.errors.values();
  assert.equal(one.count, 1);
  assert.match(one.says, /memory.*install/i);
  assert.equal(globalThis.tcEngine.held.length, 0);
});

test("a failed save gives one warning, and a change while checking disk cancels a restart", async (t) => {
  const state = windowWith(t),
    { notices } = state,
    now = 1_000_000;
  let kept = false,
    changed = false;
  const box = { input: { value: () => "writing" }, keepsNow: () => kept };
  state.exec = async (program) => {
    if (changed && program === "node") write("tc.docs.answers", { draft: "one more key" });
    return quiet(program);
  };
  state.disk["panel-engine-ask.json"] = JSON.stringify({ id: globalThis.tcEngine.id, at: now });
  joinBoxes(box);
  await tendEngine(cx, now);
  for (const ms of [4000, 35000, 40000]) await tendEngine(cx, now + ms);
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /save/);
  ranOut();
  await tendEngine(cx, now + 42000);
  assert.equal(notices.at(-1).action.name, "tc-tabs.restart-window");
  await restartWindow(cx);
  assert.equal(host.ran.length, 0);
  kept = changed = true;
  await restartWindow(cx);
  assert.equal(host.ran.length, 0);
  changed = false;
  await restartWindow(cx);
  assert.deepEqual(
    host.ran.map(([name]) => name),
    ["app.restart"],
  );
});

test("it says how much has piled up once, and fills the engine and reloads the sidebar only when this one is asked", async (t) => {
  const Buffer = globalThis.ArrayBuffer;
  t.after(() => (globalThis.ArrayBuffer = Buffer));
  const room = 40; // Pieces the engine still holds.
  globalThis.ArrayBuffer = class {
    constructor(size) {
      if (size > (room - all.held.length) * (4 << 20)) throw new Error("out of memory");
    }
  };
  const all = globalThis.tcEngine,
    disk = {},
    writes = [];
  host.reset({
    exec: quiet,
    readTextFile: async (path) => disk[path.split("/").at(-1)] ?? null,
    writeTextFile: async (path, text, was) => {
      assert.equal(was, disk[path.split("/").at(-1)] ?? null, "Herdr refuses a write over what wasn't read");
      writes.push(path);
      disk[path.split("/").at(-1)] = text;
    },
  });
  const loads = all.loads;
  localStorage.flush = async () => {};
  await tendEngine(cx, 1_001_000);
  await tendEngine(cx, 1_003_000);
  assert.deepEqual(JSON.parse(disk["panel-engine.json"]), {
    id: all.id,
    loads,
    sound: true,
    started: all.started,
    checked: 1_001_000,
    tight: false,
    exhausted: false,
  });
  assert.equal(writes.length, 1);

  disk["panel-engine-ask.json"] = JSON.stringify({ id: "another", at: 1_005_000 });
  await tendEngine(cx, 1_005_000);
  disk["panel-engine-ask.json"] = JSON.stringify({ id: all.id, at: 1_005_000 });
  await tendEngine(cx, 1_500_000);
  assert.equal(all.held.length, 0, "one for another engine, and one long past");

  disk["panel-engine-ask.json"] = JSON.stringify({ id: all.id, at: 1_501_000 });
  await tendEngine(cx, 1_501_000);
  assert.equal(all.held.length, 31, "it gives some back, so the panels can draw");
  assert.match(writes.at(-1), /\/mods\/tc-side\/engine\.json$/);
  await tendEngine(cx, 1_503_000);
  assert.equal(all.held.length, 31);
  assert.equal(writes.filter((p) => p.endsWith("/tc-side/engine.json")).length, 1, "don't queue a second swap");

  delete disk["panel-engine-ask.json"];
  await tendEngine(cx, 1_561_000);
  assert.equal(all.held.length, 0, "the installer gave up, so the engine isn't left full");
});

test("with little room left it starts afresh by itself only once input and sends have stopped", async (t) => {
  const state = windowWith(t, 100),
    all = globalThis.tcEngine;
  host.state.window.active = true;
  globalThis.tcClearing = {};
  const start = (now) => Object.assign(all, { held: [], busy: 0, ownAt: undefined, pointer: undefined, movedAt: now });
  let at = { x: 1, y: 1 };
  globalThis.window = { mouse_position: () => at };
  t.after(() => delete globalThis.window);
  const look = async (now) => {
    const before = state.starts.length;
    await tendEngine(cx, now);
    return state.starts.length - before;
  };
  let now = 5_000_000;
  start(now);
  assert.equal(await look(now), 0, "room enough");
  state.free = 30;
  at = { x: 2, y: 1 };
  assert.equal(await look((now += 2000)), 0, "someone is at it, and there's still some room");
  assert.equal(await look((now += 3000)), 1, "the pointer has rested for three seconds");
  assert.equal(await look((now += 2000)), 0, "a swap is already on the way");
  assert.equal(await look((now += 60_000)), 0, "it didn't come, so the room is given back");
  assert.equal(all.held.length, 0);
  assert.equal(await look((now += 600_000)), 1, "and it's tried again later");

  start((now += 2000));
  state.free = 100;
  globalThis.tcClearing = { left: 150 };
  host.state.window = { active: false };
  assert.equal(await look((now += 2000)), 0, "a new engine that's as full doesn't start the next one right away");
  host.state.shared = { "tc.docs.answers": { a: { sending: Date.now() } } };
  assert.equal(await look((now += 600_000)), 0, "an answer on its way would be cut off");
  host.state.shared = { "tc.changes.sending": { "C:/app": Date.now() } };
  assert.equal(await look((now += 600_000)), 0, "and so would a comment from Changes");
  host.state.shared = { "tc.failures": { "https://ci/1": { at: Date.now(), state: "going", to: { address: "t1" } } } };
  assert.equal(await look((now += 600_000)), 0, "and a Fix it");
  host.state.shared = {};
  const box = { input: { value: () => "half a comm" }, keepsNow: () => false };
  joinBoxes(box);
  assert.equal(await look((now += 600_000)), 0, "words in a box would be lost");
  box.input.value = () => {
    throw new Error("its panel is gone");
  };
  assert.equal(await look((now += 2000)), 1);

  start((now += 700_000));
  host.state.window = { active: true, platform: "windows" };
  state.free = 10;
  at = { x: 3, y: 1 };
  assert.equal(await look((now += 2000)), 0, "the engine has too little room to replace");
  assert.ok(all.exhausted);
});

test("one that keeps so much that it soon couldn't clear starts afresh at rest, however much room its last clearing left", async (t) => {
  const { starts } = windowWith(t, 80);
  host.state.window.active = true;
  const at = { x: 1, y: 1 };
  globalThis.window = { mouse_position: () => at };
  t.after(() => delete globalThis.window);
  let now = 90_000_000;
  const rests = async (kept) => {
    fresh();
    globalThis.tcClearing = kept;
    const before = starts.length;
    await tendEngine(cx, (now += 600_000)); // The first look has the pointer come to where it rests.
    const early = starts.length - before;
    await tendEngine(cx, (now += 60_000));
    return [early, starts.length - before];
  };
  assert.deepEqual(await rests({ left: 140, over: false }), [0, 0]);
  assert.deepEqual(await rests({ left: 152, over: false }), [0, 1], "one more install and it never clears again");
  assert.deepEqual(await rests({ left: 100, over: true }), [0, 1], "it couldn't clear");
  const box = { input: { value: () => "half a comm" }, keepsNow: () => false };
  joinBoxes(box);
  assert.deepEqual(await rests({ left: 156, over: false }), [0, 0], "words in a box would be lost");
});

test("it starts afresh before so much is waited for that every panel would be refused, and not for a moment's work", async (t) => {
  const { starts } = windowWith(t, 160);
  globalThis.tcClearing = {};
  const look = async (now, open) => {
    const before = starts.length;
    waits = open;
    await tendEngine(cx, now);
    assert.equal(waits, open, "what it tried is given back");
    return starts.length - before;
  };
  let now = 90_000_000;
  assert.equal(await look(now, 160), 0);
  assert.equal(await look((now += 60_000), 900), 0, "a big read, once");
  assert.equal(await look((now += 2000), 900), 0, "and it's counted once a minute");
  assert.equal(await look((now += 60_000), 160), 0, "which is over");
  assert.equal(await look((now += 60_000), 800), 0);
  assert.equal(await look((now += 60_000), 810), 1, "still there a minute later");

  fresh();
  host.state.window = { active: true, platform: "windows" };
  let x = 0;
  globalThis.window = { mouse_position: () => ({ x: x++, y: 1 }) };
  t.after(() => delete globalThis.window);
  assert.equal(await look((now += 700_000), 800), 0);
  assert.equal(await look((now += 60_000), 800), 0, "someone is at it, and there's still some room");
  assert.equal(await look((now += 2000), 980), 0, "even nearly full must wait for a drag");
  const resting = x;
  globalThis.window.mouse_position = () => ({ x: resting, y: 1 });
  await look((now += 2000), 980);
  assert.equal(await look((now += 3000), 980), 1);
});

test("a window from before the fix is never started afresh, asked or full, since that could end it", async (t) => {
  const { starts, disk } = windowWith(t, 160),
    all = globalThis.tcEngine;
  let now = 200_000_000;
  const look = async (sound) => {
    all.sound = sound;
    now += 700_000;
    disk["panel-engine-ask.json"] = JSON.stringify({ id: all.id, at: now });
    await tendEngine(cx, now);
    return starts.length;
  };
  assert.equal(await look(undefined), 0);
  assert.equal(all.held.length, 0);
  assert.equal(await look(true), 1);
});

test("filter and find on what a map gives do what they always did", () => {
  const map = new Map([1, 2, 3, 4].map((n) => [n, { n }])),
    seen = [];
  assert.deepEqual([...map.values().filter(({ n }, at) => (seen.push(at), n % 2 === 0))], [{ n: 2 }, { n: 4 }]);
  assert.deepEqual(seen, [0, 1, 2, 3]);
  assert.deepEqual(
    [
      ...map
        .values()
        .filter(() => true)
        .filter(({ n }) => n > 3),
    ],
    [{ n: 4 }],
  );
  assert.deepEqual([...[[1], [2]].values().filter(() => true)], [[1], [2]], "a list in it stays a list");
  assert.equal(map.values().find((_, at) => at === 2).n, 3);
  assert.equal(
    map.keys().find((n) => n > 9),
    undefined,
  );
  const rest = map.keys();
  assert.equal(
    rest.find((n) => n === 2),
    2,
  );
  assert.deepEqual([...rest], [3, 4], "it stops at the one it found");
});
