import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DANGER, MANY, freshEngine, idleIn, noRoom, sent, stillOpen, roomStatus, saysClosed } from "./fresh-engine.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const open = async () => false; // What `closed` says of a window that's there.

// A window whose clock moves only while something waits, and whose panels do what they're asked.
function herdr(
  t,
  { loads = MANY, answers = true, errors = [], overlays = () => [], still = () => 90_000, sound = true } = {},
) {
  const app = tempFolder("fresh-");
  t.after(() => rmSync(app, { recursive: true, force: true }));
  const at = { now: 1_000_000, asked: 0 };
  const write = (id, loads) =>
    writeFileSync(join(app, "panel-engine.json"), JSON.stringify({ id, loads, sound, checked: at.now }));
  if (loads) write("old", loads);
  const run = (more, check = freshEngine) =>
    check(app, {
      platform: "win32",
      closed: open,
      clock: () => at.now,
      idle: async () => still(at.now - 1_000_000),
      look: async () => ({ overlays: overlays(at.now - 1_000_000), errors: at.asked ? errors : [] }),
      rest: async (ms) => {
        at.now += ms;
        if (!existsSync(join(app, "panel-engine-ask.json"))) {
          if (JSON.parse(readFileSync(join(app, "panel-engine.json"))).id === "old") write("old", loads);
          return;
        }
        assert.equal(JSON.parse(readFileSync(join(app, "panel-engine-ask.json"), "utf8")).id, "old");
        at.asked += 1;
        if (answers) write("new", Math.min(10, at.asked * 5));
      },
      ...more,
    });
  return {
    app,
    at,
    run,
    write,
    room: (more) => run(more, noRoom),
    asking: () => existsSync(join(app, "panel-engine-ask.json")),
  };
}

function update(t, keptMB, { names = ["tc-side", "tc-search"], ...options } = {}) {
  const one = herdr(t, { loads: 8, ...options });
  const staged = join(one.app, ".install.test");
  for (const name of names) {
    const made = join(staged, ".one", name, ".pieces");
    mkdirSync(made, { recursive: true });
    mkdirSync(join(staged, name));
    mkdirSync(join(one.app, "mods", name), { recursive: true });
    writeFileSync(join(one.app, "mods", name, "main.js"), 'const names = ["same.js"];');
    writeFileSync(join(staged, name, "main.js"), 'const names = ["same.js", "new.js"];');
    writeFileSync(join(made, "same.js"), Buffer.alloc(1 << 20));
    writeFileSync(join(made, "new.js"), Buffer.alloc(1 << 20));
  }
  const state = (id, keptMB) =>
    writeFileSync(
      join(one.app, "panel-engine.json"),
      JSON.stringify({
        id,
        loads: 8,
        started: one.at.now - 120_000,
        checked: one.at.now,
        sound: true,
        panels: ["tc-side"],
        keptMB,
        clearedAt: one.at.now,
      }),
    );
  state("old", keptMB);
  return { ...one, state, staged };
}

test("only new pieces of loaded panels count, and at 150 MB the installer waits for a fresh engine", async (t) => {
  const one = update(t, 140);
  const check = () =>
    one.room({
      staged: one.staged,
      rest: async (ms) => {
        one.at.now += ms;
        if (one.asking() && ++one.at.asked >= 2) one.state("new", 109);
      },
    });
  assert.equal(await check(), null);
  assert.equal(one.at.asked, 0);
  one.state("old", 141);
  assert.equal(await check(), null);
  assert.ok(one.at.asked >= 2, "the update must wait for the restart");
  assert.equal(one.asking(), false);
});

for (const [reason, options, says] of [
  ["typing", { still: () => 0 }, /Herdr was in use/],
  ["an unconfirmed draft", { answers: false }, /panels didn't start afresh/],
  ["a send", {}, /still sending/],
  ["an overlay", { overlays: () => ["tc-search"] }, /Herdr was in use/],
]) {
  test(`before read-ahead, ${reason} holds the update for later`, async (t) => {
    const one = update(t, 156, options);
    if (reason === "a send")
      writeFileSync(
        join(one.app, "shared.json"),
        JSON.stringify({ "tc.docs.answers": { a: { sending: one.at.now } } }),
      );
    const why = await one.room({ staged: one.staged });
    assert.match(why, /^NOTE  [^\n]*update[^\n]*later[^\n]*$/);
    assert.match(why, says, "and it says why, not that there's no room");
    assert.equal(roomStatus(why), 4, "so it's tried again");
    assert.equal(one.asking(), false);
    if (reason === "an unconfirmed draft") assert.ok(one.at.asked > 0);
    else assert.equal(one.at.asked, 0);
  });
}

test("a Mac at 121 MB can install a 29 MB update with Herdr fully closed", async (t) => {
  const one = update(t, 121);
  const check = (more) => one.room({ staged: one.staged, platform: "darwin", ...more });
  assert.equal(await check(), null, "a small change still goes through");
  writeFileSync(join(one.staged, ".one/tc-side/.pieces/new.js"), Buffer.alloc(4.75 * (1 << 20)));
  const why = await check();
  assert.match(why, /^NOTE .*quit Herdr completely.*\.\/install\.sh.*before reopening/i);
  assert.equal(roomStatus(why), 7, "only a closed window helps, so it isn't tried again");
  assert.equal(one.at.asked, 0);
  assert.equal(await check({ look: async () => null, rest: async () => {} }), null);
});

test("a restart that loses a panel names it and fails before read-ahead", async (t) => {
  const one = update(t, 156, { errors: ["mod tc-docs: failed", "mod tc-side: failed"] });
  const why = await one.room({ staged: one.staged });
  assert.match(why, /^WARN .*tc-docs.*tc-side.*close Herdr's window/);
  assert.equal(roomStatus(why), 5);
  assert.equal(one.asking(), false);
  assert.ok(one.at.asked > 0);
});

test("a second install leaves a 126 MB replacement alone when the same update still won't fit", async (t) => {
  const one = update(t, 126);
  writeFileSync(join(one.staged, ".one/tc-side/.pieces/new.js"), Buffer.alloc(7.5 * (1 << 20)));
  const side = join(one.app, "mods/tc-side");
  let starts = 0;
  const check = () =>
    one.room({
      staged: one.staged,
      rest: async (ms) => {
        one.at.now += ms;
        if (!one.asking()) return;
        const { id } = JSON.parse(readFileSync(join(one.app, "panel-engine-ask.json")));
        if (id !== JSON.parse(readFileSync(join(one.app, "panel-engine.json"))).id) return;
        const at = one.at.now - 500;
        writeFileSync(
          join(side, "engine.json"),
          JSON.stringify({ after: id, at, reasons: [{ at, why: "installer" }] }),
        );
        one.state(`new-${++starts}`, 126);
        const path = join(one.app, "panel-engine.json");
        writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path)), started: at + 500 }));
      },
    });
  assert.ok(await check());
  assert.equal(starts, 1);
  const why = await check();
  assert.equal(starts, 1, "a second attempt must not restart all panels again");
  assert.match(why, /close Herdr.*\.\/install\.sh/i);
  assert.equal(roomStatus(why), 7, "only a closed window helps, so it isn't tried again");
  assert.equal(one.asking(), false);
  writeFileSync(join(one.staged, ".one/tc-side/.pieces/new.js"), Buffer.alloc(1 << 20));
  assert.equal(await check(), null, "a smaller update still fits");
  writeFileSync(join(one.app, "commit.txt"), "installed\n");
  writeFileSync(join(one.staged, ".one/tc-side/.pieces/new.js"), Buffer.alloc(7.5 * (1 << 20)));
  assert.ok(await check());
  assert.equal(starts, 2, "the successful install has since added more code to free");
});

test("a replacement still too full to take the update gets no second request or read-ahead", async (t) => {
  const one = update(t, 156);
  const why = await one.room({
    staged: one.staged,
    rest: async (ms) => {
      one.at.now += ms;
      if (one.asking()) {
        assert.equal(JSON.parse(readFileSync(join(one.app, "panel-engine-ask.json"))).id, "old");
        one.state("new", 165);
      }
    },
  });
  assert.match(why, /^NOTE .*close Herdr.*\.\/install\.sh/);
});

test("an old sidebar's minute reading guards its own upgrade and the installer waits for the next engine's reading", async (t) => {
  const names = ["tc-docs", "tc-side", "tc-changes", "tc-files"];
  const one = update(t, 149, { names });
  // No panel names in the old report. The four largest changes together project another 47 MB.
  for (const name of names) writeFileSync(join(one.staged, ".one", name, ".pieces/new.js"), Buffer.alloc(1_650_000));
  const draws = join(one.app, "herdr-draws.jsonl");
  const minute = (engineSeconds, keptMB) =>
    writeFileSync(
      draws,
      JSON.stringify({
        at: new Date(one.at.now),
        memory: { engineSeconds, keptMB, loads: 4, secondsSinceClear: 1 },
      }),
    );
  const old = (id, started) =>
    writeFileSync(
      join(one.app, "panel-engine.json"),
      JSON.stringify({
        id,
        started,
        sound: true,
        loads: 4,
        checked: one.at.now,
      }),
    );
  old("old", one.at.now - 120_000);
  minute(120, 149);
  let started;
  assert.equal(
    await one.room({
      staged: one.staged,
      rest: async (ms) => {
        one.at.now += ms;
        if (one.asking()) started ??= one.at.now;
        old("new", started);
        if (one.at.now - started >= 60_000) minute((one.at.now - started) / 1000, 121);
      },
    }),
    null,
  );
  assert.ok(one.at.now - started >= 60_000);
  assert.equal(one.asking(), false);
});

for (const [platform, log] of [
  ["win32", true],
  ["win32", false],
  ["darwin", true],
]) {
  test(`on ${platform} a sidebar from before memory reports can upgrade ${log ? "with an old log" : "without a log"}`, async (t) => {
    const one = update(t, 156);
    one.write("old", 8);
    if (log) writeFileSync(join(one.app, "herdr-draws.jsonl"), JSON.stringify({ draws: {}, at: new Date(one.at.now) }));
    const check = () => one.room({ staged: one.staged, platform });
    assert.equal(await check(), null);
    assert.equal(one.at.asked, 0);
    const file = join(one.app, "panel-engine.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), tight: true }));
    assert.match(await check(), /start afresh/);
  });
}

test("a hidden window with a current heartbeat but hours since clearing offers a safe way to retry", async (t) => {
  const one = update(t, 109);
  one.at.now += 3 * 60 * 60_000;
  const file = join(one.app, "panel-engine.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), checked: one.at.now }));
  const check = () => one.room({ staged: one.staged });
  assert.match(await check(), /^NOTE  .*reopen Herdr.*later/);
  assert.equal(one.at.asked, 0);
  one.state("old", 109);
  assert.equal(await check(), null);
});

test("no current clearing means no permission to read ahead or to restart", async (t) => {
  for (const clearedAt of [undefined, 1, 1_000_001]) {
    const one = update(t, 109);
    const file = join(one.app, "panel-engine.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), clearedAt }));
    assert.match(await one.room({ staged: one.staged }), /later/);
    assert.equal(one.at.asked, 0);
  }
});

test("only a confirmed fresh engine with room below urgency can take a large update above 150 MB", async (t) => {
  for (const [mb, sourceMB, allowed] of [
    [120, 6, true],
    [125, 7.5, true], // 168 MB projected
    [126, 7.5, false],
    [124, 8, true], // 170 MB projected
    [125, 8, false], // 171 MB projected
  ]) {
    const one = update(t, 156);
    writeFileSync(join(one.staged, ".one/tc-side/.pieces/new.js"), Buffer.alloc(sourceMB * (1 << 20)));
    const why = await one.room({
      staged: one.staged,
      rest: async (ms) => {
        one.at.now += ms;
        if (one.asking()) one.state("new", mb);
      },
    });
    assert.equal(why === null, allowed, `${mb} MB kept and ${sourceMB} MB of new code`);
  }
});

test("an exhausted window refuses both new code and --now even when it started with the iterator fix", async (t) => {
  for (const [state, errors] of [
    [{ exhausted: true }, []],
    [{}, ["tc-docs: out of memory"]],
    [{}, ['tc-side: Null"null"']],
  ]) {
    const one = herdr(t, { loads: 9 });
    writeFileSync(join(one.app, "panel-engine.json"), JSON.stringify({ id: "old", loads: 9, sound: true, ...state }));
    const look = async () => ({ errors, overlays: [] });
    assert.match(await noRoom(one.app, { closed: open, look }), /^WARN .*terminal/);
    assert.match(await one.run({ now: true, look }), /^WARN .*terminal/);
    assert.equal(one.at.asked, 0);
  }
});

test("a silent sidebar, or an error logged after it started, blocks an install and an explicit request", async (t) => {
  const one = herdr(t),
    look = async () => ({ errors: [], overlays: [] });
  const state = { id: "old", loads: MANY, sound: true, started: 1000, checked: 1000 };
  const check = async () => {
    writeFileSync(join(one.app, "panel-engine.json"), JSON.stringify(state));
    assert.match(await noRoom(one.app, { closed: open, look, clock: () => one.at.now }), /^WARN .*terminal/);
    assert.match(await one.run({ now: true }), /^WARN .*terminal/);
    assert.equal(one.at.asked, 0);
  };
  await check();
  state.checked = one.at.now;
  writeFileSync(join(one.app, "herdr-errors.jsonl"), JSON.stringify({ last: new Date(2000), says: "out of memory" }));
  await check();
  state.started = 3000;
  writeFileSync(join(one.app, "panel-engine.json"), JSON.stringify(state));
  assert.equal(await noRoom(one.app, { closed: open, look, clock: () => one.at.now }), null);
});

test("exhaustion on disk still blocks new code if the window itself no longer answers", async (t) => {
  const one = herdr(t);
  writeFileSync(
    join(one.app, "panel-engine.json"),
    JSON.stringify({ id: "old", loads: 10, sound: true, exhausted: true }),
  );
  const look = async () => null;
  assert.match(await noRoom(one.app, { closed: open, look, rest: async () => {} }), /^WARN .*terminal/);
  assert.match(await one.run({ now: true, look }), /^WARN .*terminal/);
  assert.equal(one.at.asked, 0);
});

test("a window near the limit gets no new code, even if status stops answering", async (t) => {
  const one = herdr(t);
  const state = { id: "old", loads: 12, sound: true, tight: true, checked: one.at.now };
  writeFileSync(join(one.app, "panel-engine.json"), JSON.stringify(state));
  for (const seen of [{ errors: [] }, null]) {
    const its = { closed: open, look: async () => seen, rest: async () => {}, clock: () => one.at.now };
    const why = await noRoom(one.app, its);
    assert.match(why, /^NOTE .*left for later: .*start afresh/);
    assert.equal(roomStatus(why), 4, "it passes by itself, so it's tried again");
  }
  one.write("new", 10);
  assert.equal(await noRoom(one.app, { closed: open, look: async () => ({}), clock: () => one.at.now }), null);
});

test("the panels start afresh once enough has piled up, and the line says they all came back", async (t) => {
  const one = herdr(t);
  assert.match(await one.run(), /^OK .* came back without an error$/);
  assert.equal(one.at.asked, 3, "it waits until no more of them load");
  assert.equal(one.asking(), false);
});

test("nothing happens and nothing is said with little piled up, with no window open, or where Herdr never ran", async (t) => {
  for (const [state, more] of [
    [{ loads: MANY - 1 }, {}],
    [{}, { look: async () => null }],
    [{ loads: 0 }, { now: true }],
  ]) {
    const one = herdr(t, state);
    assert.equal(await one.run(more), null);
    assert.equal(one.at.asked, 0);
  }
  assert.match(await herdr(t, { loads: 11 }).run({ now: true }), /^OK/);
});

test("the installer waits for the ordinary minute before starting its 45-second request", async (t) => {
  const one = herdr(t, { still: (ms) => ms });
  assert.match(await one.run({ now: true }), /^OK/);
  assert.ok(one.at.now - 1_000_000 >= 60_000);
  const tight = herdr(t, { still: () => 3000 });
  writeFileSync(
    join(tight.app, "panel-engine.json"),
    JSON.stringify({ id: "old", loads: MANY, sound: true, tight: true, checked: tight.at.now }),
  );
  assert.match(await tight.run(), /^OK/);
  assert.ok(tight.at.now - 1_000_000 < 60_000);
});

test("it waits while you type or have something open, and gives up in the end", async (t) => {
  const typing = herdr(t, { still: (ms) => (ms < 100_000 ? 0 : 90_000) });
  assert.match(await typing.run(), /^OK/);
  assert.ok(typing.at.now - 1_000_000 >= 100_000);
  const search = herdr(t, { overlays: (ms) => (ms < 50_000 ? ["tc-notice", "tc-search"] : ["tc-notice"]) });
  assert.match(await search.run(), /^OK/, "a toast doesn't count");
  const looks = [{ overlays: [] }, null, { overlays: ["tc-search"] }, { overlays: [] }];
  const slow = herdr(t);
  assert.match(
    await slow.run({
      look: async () => {
        const one = looks.length ? looks.shift() : { overlays: [] };
        return one && { errors: [], ...one };
      },
    }),
    /^OK/,
  );
  assert.ok(slow.at.now - 1_000_000 >= 20_000, "no answer isn't taken for nothing open");
  let seen = 0;
  const closed = herdr(t);
  assert.equal(await closed.run({ look: async () => (seen++ ? null : { overlays: [], errors: [] }) }), null);
  assert.equal(closed.at.asked, 0);
  const beaten = herdr(t, { still: (ms) => (ms < 30_000 ? 0 : (beaten.write("new", 10), 90_000)) });
  assert.equal(await beaten.run(), null, "another install got there first");
  assert.equal(beaten.at.asked, 0);
  const busy = herdr(t, { still: () => 0 });
  assert.match(await busy.run(), /^NOTE .*the next install tries again$/);
  assert.equal(busy.at.asked, 0);
  assert.ok(busy.at.now - 1_000_000 <= 240_000);
  assert.match(await herdr(t, { still: () => 0, loads: DANGER }).run(), /^WARN/);
  assert.match(await herdr(t, { still: () => null }).run(), /couldn't be read/);
});

test("it says what to do when the panels don't start afresh or one doesn't come back, and on a Mac", async (t) => {
  const deaf = herdr(t, { answers: false });
  assert.match(await deaf.run(), /^WARN .*close Herdr's window and open it again/);
  assert.equal(deaf.asking(), false);
  assert.match(await herdr(t, { errors: ["tc-docs: boom"] }).run(), /^WARN .*tc-docs: boom.*close Herdr's window/);
  const mac = herdr(t);
  assert.match(await mac.run({ platform: "darwin" }), /^NOTE .*close Herdr's window/);
  assert.equal(mac.at.asked, 0);
});

test("an install lets what's being sent from Docs, the Inbox or Changes get there first, for a while", async () => {
  const app = tempFolder("sent-"),
    at = { now: 1_800_000_000_000 },
    keep = (all) => writeFileSync(join(app, "shared.json"), JSON.stringify(all)),
    // How long it waited, on a clock that moves only while it does. What's being sent gets there after `gone`.
    took = async (gone = Infinity) => {
      const began = at.now;
      await sent(app, {
        closed: open,
        clock: () => at.now,
        rest: async (ms) => {
          at.now += ms;
          if (at.now - began >= gone) keep({});
        },
      });
      return at.now - began;
    };
  assert.equal(await took(), 0, "with nothing kept yet");
  keep({ "tc.docs.answers": { a: { sending: at.now - 90_000 }, b: {} }, "tc.side.answers": { sending: {} } });
  assert.equal(await took(), 0, "one from long ago is over");
  for (const sending of [
    (now) => ({ "tc.docs.answers": { a: { sending: now } } }),
    (now) => ({ "tc.side.answers": { sending: { hq: now } } }),
    (now) => ({ "tc.changes.sending": { "C:/app": now } }),
    (now) => ({
      "tc.failures": { "https://ci/1": { at: now, state: "going" }, "https://ci/2": { at: 1, state: "gone" } },
    }),
  ]) {
    keep(sending(at.now));
    assert.equal(await took(), 30_000, "it doesn't wait for good");
    keep(sending(at.now));
    assert.equal(await took(4000), 4000, "it goes on once that has gone");
  }
});

test("a timed-out send or a held mouse button does not give an install permission to reload code", async () => {
  const app = tempFolder("blocked-install-");
  writeFileSync(join(app, "panel-engine.json"), "{}");
  let at = 1_000_000;
  const check = async (still) =>
    sent(app, { now: false, closed: open, clock: () => at, rest: async (ms) => (at += ms), idle: async () => still });
  assert.equal(await check(0), false);
  assert.equal(await check(null), false);
  assert.equal(await check(3000), true);
  writeFileSync(join(app, "shared.json"), JSON.stringify({ "tc.changes.sending": { a: at } }));
  assert.equal(await check(3000), false);
});

// On 2027-01-02 a closed install left every panel out: somebody was typing in another program, and nothing asked if Herdr was open.
test("with the window closed the panels go in while you type elsewhere, and one that's only slow still waits", async () => {
  const app = tempFolder("closed-install-");
  writeFileSync(join(app, "panel-engine.json"), JSON.stringify({ id: "left", tight: true, exhausted: true }));
  // What the closed window was sending can't be cut off anymore.
  writeFileSync(join(app, "shared.json"), JSON.stringify({ "tc.changes.sending": { a: 1_000_000 } }));
  const check = async (closed) => {
    let at = 1_000_000;
    const its = { clock: () => at, rest: async (ms) => (at += ms), idle: async () => 0, closed: async () => closed };
    return { clear: await sent(app, { now: false, ...its }), took: at - 1_000_000 };
  };
  assert.deepEqual(await check(true), { clear: true, took: 0 });
  assert.deepEqual(await check(false), { clear: false, took: 30_000 });
  const its = { look: async () => null, rest: async () => {} };
  assert.equal(await noRoom(app, { ...its, closed: async () => true }), null, "its full engine went with it");
  assert.match(await noRoom(app, { ...its, closed: async () => false }), /^WARN .*ran out of memory/);
});

test("only a connection nobody takes says that the window is closed", () => {
  const says = (stderr, more) => saysClosed({ code: 2, stderr, ...more }),
    at = "herdr-app: no Herdr window at C:/app/herdr-app.sock:";
  assert.equal(says(`${at} the target machine actively refused it. (os error 10061)`), true);
  assert.equal(says(`${at} Connection refused (os error 61)`), true);
  assert.equal(says(`${at} No such file or directory (os error 2)`), true);
  assert.equal(says(`${at} Access is denied. (os error 5)`), false);
  assert.equal(says("", { code: null, killed: true }), false, "it didn't answer in time");
  assert.equal(says(undefined, { code: "ENOENT" }), false, "there's no herdr-app to ask");
});

test("the installer waits up to half a minute for a three-second pause", async () => {
  const app = tempFolder("hands-off-"),
    // How long it waited with somebody whose last key was `still` ms ago at each look.
    took = async (still, its = {}) => {
      let at = 1_000_000;
      const began = at;
      await sent(app, {
        now: false,
        closed: open,
        clock: () => at,
        rest: async (ms) => (at += ms),
        idle: async () => still(at - began),
        ...its,
      });
      return at - began;
    };
  const typing = () => 0;
  assert.equal(await took(typing), 0, "with no panels in yet there's nobody to disturb");
  writeFileSync(join(app, "panel-engine.json"), "{}");
  assert.equal(await took(() => 3000), 0);
  assert.equal(await took((gone) => gone), 3000, "your last key was just now");
  assert.equal(await took(typing), 30_000, "it stops waiting");
  assert.equal(await took(() => null), 0, "whether you're there can't be read");
  assert.equal(await took(typing, { now: true }), 0, "--now");
  // An answer that takes long uses up the same half minute.
  writeFileSync(join(app, "shared.json"), JSON.stringify({ "tc.docs.answers": { a: { sending: 1_000_000 } } }));
  assert.equal(await took(typing), 30_000);
  // Send is often the last key you press, so one that began during the pause gets there too: typed until 2s, sent then, and there at 12s.
  writeFileSync(join(app, "shared.json"), "{}");
  let at = 1_000_000;
  const rest = async (ms) => {
    at += ms;
    const on = at >= 1_002_000 && at < 1_012_000;
    writeFileSync(join(app, "shared.json"), JSON.stringify(on ? { "tc.changes.sending": { a: 1_002_000 } } : {}));
  };
  await sent(app, { now: false, closed: open, clock: () => at, rest, idle: async () => Math.max(0, at - 1_002_000) });
  assert.equal(at, 1_012_000, "it isn't cut off, and the update goes in right after");
});

test("a Mac says how long nobody was there", () => {
  assert.equal(idleIn('    | |   "HIDIdleTime" = 4200000000\n    | |   "HIDPointerAcceleration" = 45056\n'), 4200);
  assert.equal(idleIn(""), null);
});

test("a window opened before the fix gets no fresh engine and no more code once much has piled up, and any other does", async (t) => {
  const old = herdr(t, { sound: null });
  assert.match(await old.run(), /^NOTE .*could end it; when it suits you, close Herdr's window/);
  assert.equal(old.at.asked, 0);
  const says = (state, look = async () => ({})) => {
    const app = tempFolder("room-");
    t.after(() => rmSync(app, { recursive: true, force: true }));
    if (state) writeFileSync(join(app, "panel-engine.json"), JSON.stringify(state));
    return noRoom(app, { look, rest: async () => {}, closed: open });
  };
  assert.match(await says({ id: "a", loads: 11 }), /^WARN .*left as they are.*run \.\/install\.sh again right away$/);
  const looks = [null, {}];
  assert.match(
    await says({ id: "a", loads: 11 }, async () => looks.shift()),
    /^WARN/,
    "a slow answer isn't a closed window",
  );
  assert.equal(await says({ id: "a", loads: 10 }), null);
  assert.equal(await says({ id: "a", loads: 60, sound: true }), null);
  assert.equal(await says({ id: "a", loads: 60 }, async () => null), null, "no window is open");
  assert.equal(await says(null), null);
});

test("a window that was open before an install and is gone after it is named loudly, and a slow answer isn't gone", async () => {
  const says = (looks) =>
    stillOpen("C:/his/herdr-app", { look: async () => looks.shift() ?? null, rest: async () => {} });
  assert.match(await says([]), /^WARN {2}HERDR'S WINDOW IS GONE: the one of C:\/his\/herdr-app /);
  assert.equal(await says([null, null, {}]), null);
  assert.equal(await says([{}]), null);
});
