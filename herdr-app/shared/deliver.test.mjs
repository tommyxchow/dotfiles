import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";
import { keyless } from "./send.js";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import fsp from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { nodeAs } from "../test/node-as.mjs";
import { tempFolder } from "../test/temp-folder.mjs";
import { PATIENCE, until } from "../test/patience.mjs";

const { bothFailed, boxOf, chatAt, chatOnceUp, deliver, hasArrived, isHeld, sendBoth, clearOldSends } =
  await loadMod("../shared/deliver.js");
test("a reused process number belongs to the later chat in either account", async () => {
  const files = new Map();
  host.reset({ readTextFile: async (path) => files.get(path) ?? null });
  const put = (dir, startedAt) =>
    files.set(`/fake/home/${dir}/sessions/51.json`, JSON.stringify({ sessionId: dir, startedAt }));
  put(".claude", 100);
  put(".claude2", 200);
  const { claudeSession } = await loadMod("../shared/claude-session.js");
  const latest = await claudeSession(51);
  assert.equal(latest.session.sessionId, ".claude2");
  assert.equal(latest.folders[0], "/fake/home/.claude2");
  put(".claude", 300);
  assert.equal((await claudeSession(51)).session.sessionId, ".claude");
  put(".claude2", 300);
  await assert.rejects(claudeSession(51));
});
test("a second-account chat is identified before sending and a conflicting session is unsafe", async () => {
  const files = new Map([["/fake/home/.claude2/sessions/90001.json", '{"sessionId":"second"}']]);
  host.reset({ chats: () => ({ pid: 90001 }), readTextFile: async (path) => files.get(path) ?? null });
  assert.equal(await chatAt("t1"), "90001 second");
  host.state.chats = () => ({ pid: 90001, id: "different" });
  assert.equal(await chatAt("t1"), null);
});
const after = async (said, ms, arrived = "no") => {
  const calls = [];
  let now = Date.now();
  host.reset({
    exec: async () => {
      throw new Error("not this one");
    },
    arrived: () => arrived,
    hc: async (args, options) => {
      calls.push([args, options?.timeout ?? null]);
      if (options) {
        now += ms;
        if (said instanceof Error) throw said;
      }
      return said instanceof Error ? { code: 0, stdout: "", stderr: "" } : said;
    },
  });
  const { now: real } = Date;
  Date.now = () => now;
  try {
    await deliver({ address: "t1", chat: "90001 a" }, "10b", { spawn() {}, sleep: async (ms) => void (now += ms) });
    return { calls };
  } catch (e) {
    return { calls, why: e.message };
  } finally {
    Date.now = real;
  }
};
const ok = { code: 0, stdout: "", stderr: "" },
  args = ["send", "t1", "10b"];

function longSend({ missing = false, reply = "result: {turn:1,started:true}" } = {}) {
  const root = tempFolder("long-send-"),
    bin = join(root, "bin"),
    results = [],
    fallback = [];
  mkdirSync(bin);
  if (!missing) nodeAs(join(bin, "hc"));
  const env = { ...process.env, PATH: bin, HC_SESSION: "test-long-send" };
  delete env.Path;
  writeFileSync(
    join(root, "connect"),
    `
    require("readline").createInterface({input:process.stdin}).on("line", line => {
      const {id,method,params} = JSON.parse(line);
      require("fs").appendFileSync("received", JSON.stringify([method,params])+"\\n");
      console.log(JSON.stringify({id, ${reply}}));
    });`,
  );
  host.reset({
    appHome: root,
    writeTextFile: async (path, text) => writeFileSync(path, text, { flag: "wx" }),
    hc: async (args) => (fallback.push(args), ok),
    exec: async (command, [file, ...args]) => {
      assert.equal(command, "node");
      assert.ok(args.join(" ").length < 500);
      const script = fileURLToPath(new URL(`../mods/${file.split("/mods/").at(-1)}`, import.meta.url));
      return new Promise((resolve) =>
        execFile(
          process.execPath,
          [script, ...args],
          { cwd: root, env, timeout: PATIENCE },
          (error, stdout, stderr) => {
            results.push({ stdout, stderr, files: readdirSync(root).filter((name) => name.startsWith("send-")) });
            resolve({ code: error?.code ?? 0, stdout, stderr });
          },
        ),
      );
    },
  });
  return { root, results, fallback };
}
test("a long Send reaches the same terminal once through stdin, including quotes, line breaks and emoji", async () => {
  const { root, results, fallback } = longSend();
  const messages = ['a"\\🌳\r\n'.repeat(5000) + "\r\nEnd\u001b[201~", '"'.repeat(18000), "b".repeat(70000)];
  for (const words of messages) await deliver({ address: "t1", chat: "90001 a" }, words, { spawn() {} });
  assert.deepEqual(fallback, []);
  for (const { files } of results)
    assert.deepEqual(files, [], "the helper removed its file before the panel heard back");
  assert.deepEqual(
    readFileSync(join(root, "received"), "utf8")
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s)),
    messages.map((words) => ["terminal.send", { terminal: "t1", text: keyless(words) }]),
  );
  assert.deepEqual(readdirSync(root).sort(), ["bin", "connect", "received"]);
});

test("when hc can't start the long message stays and never goes on a command line", async () => {
  const words = "x".repeat(36000),
    to = { address: "t1", chat: "90001 a" };
  const { results, fallback } = longSend({ missing: true });
  await assert.rejects(deliver(to, words, { spawn() {} }), { long: true });
  assert.equal(results[0].stdout, "not prepared");
  assert.deepEqual(fallback, []);
});

test("hc refusing a long message says why all the way back to the panel without retrying", async () => {
  const { results, fallback } = longSend({ reply: 'error:{data:{kind:"blocked"},message:"busy"}' });
  await assert.rejects(
    deliver({ address: "t1", chat: "90001 a" }, "x".repeat(36000), { spawn() {} }),
    /waiting on a prompt/,
  );
  assert.equal(results[0].stdout, "refused");
  assert.deepEqual(JSON.parse(results[0].stderr), { error: { kind: "blocked", message: "busy" } });
  assert.deepEqual(fallback, []);
});

test("on startup only old send files in the panel's own folder go away", async () => {
  const root = tempFolder("old-sends-"),
    old = `send-${Date.now() - 3600000}-ax3.txt`,
    recent = `send-${Date.now()}-ab1.txt`,
    keep = ["nested", recent, old + ".bak", "x" + old, "send-123-a-b.txt", "send-hello-x.txt"];
  mkdirSync(join(root, "nested"));
  for (const name of [...keep.slice(1), old, "nested/" + old]) writeFileSync(join(root, name), "private");
  host.reset({ appHome: root });
  const later = [];
  await clearOldSends({ timer: { after: (ms, fn) => later.push({ ms, fn }) } });
  assert.deepEqual(readdirSync(root).sort(), keep.sort());
  assert.deepEqual(readdirSync(join(root, "nested")), [old]);
  assert.equal(later.length, 1);
  const [{ ms, fn }] = later;
  assert.equal(ms, 20 * 60_000);
  const now = Date.now;
  try {
    Date.now = () => now() + ms;
    const active = `send-${Date.now()}-stillgoing.txt`;
    writeFileSync(join(root, active), "active");
    await fn();
    assert.ok(!readdirSync(root).includes(recent));
    assert.ok(readdirSync(root).includes(active));
    assert.equal(later.length, 1);
  } finally {
    Date.now = now;
  }
});

test("a long Send checks the chat and the words again after writing, and removes the file even if they changed", async () => {
  for (const differentChat of [true, false]) {
    const root = tempFolder("long-change-"),
      sent = [];
    let words = "w".repeat(38000),
      chat = "a";
    host.reset({
      appHome: root,
      chats: () => ({ pid: 90001, id: chat }),
      writeTextFile: async (path, text) => {
        writeFileSync(path, text, { flag: "wx" });
        if (differentChat) chat = "b";
        else words = "what's left";
      },
      hc: async (args) => (sent.push(args[2]), ok),
    });
    const result = deliver({ address: "t1", chat: "90001 a" }, () => words, { spawn() {} });
    if (differentChat) await assert.rejects(result, { isElse: true });
    else await result;
    assert.deepEqual(sent, differentChat ? [] : ["what's left"]);
    await until(() => !readdirSync(root).length); // Deleted beside the send, which doesn't wait for it.
  }
});

test("a missing long Send receipt never sends the short parts again, and a reload checks the full message", async () => {
  const text = "q".repeat(33000),
    calls = [];
  let shorter = 0,
    saved;
  host.reset({
    writeTextFile: async (_file, words) => {
      saved = words;
    },
    exec: async (_command, [_script, verb, ...args]) => {
      calls.push(verb);
      assert.ok(args.join(" ").length < 500);
      assert.equal(saved, text);
      saved = null;
      if (verb === "send-file") throw new Error("lost reply");
      return { ...ok, stdout: "yes" };
    },
  });
  await assert.rejects(
    deliver({ address: "t1", chat: "90001 a", shorter: () => ++shorter }, () => text, { spawn() {} }),
    { maybe: true },
  );
  assert.equal(shorter, 0);
  assert.equal(await hasArrived("t1", { text, since: 1, last: 1 }, {}), true);
  assert.deepEqual(calls, ["send-file", "arrived-file"]);
});

test("words held for longer than Herdr's own 30 seconds still go, once", async () => {
  assert.deepEqual(await after(ok, 61_000), { calls: [[args, 600_000]] });
});
test("what didn't go says why, and what was held to the end isn't tried again", async () => {
  assert.match(
    (await after({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }, 10)).why,
    /waiting on a prompt/,
  );
  const { calls, why } = await after(new Error("too long"), 600_000);
  assert.equal(calls.length, 1);
  assert.match(why, /words of yours were waiting there/);
  assert.match((await after(new Error("too long"), 600_000, "unknown")).why, /may have arrived already/);
});
test("a send that broke off after it had begun goes again only where the chat shows it isn't there", async () => {
  const tries = async (arrived) => (await after(new Error("broke off"), 5000, arrived)).calls.length;
  assert.deepEqual([await tries("yes"), await tries("unknown"), await tries("no")], [1, 1, 2]);
});
test("where hc isn't on the path Herdr's own is used", async () => {
  assert.deepEqual(await after(new Error("not found"), 5), {
    calls: [
      [args, 600_000],
      [args, null],
    ],
  });
});

// One send, with what each look at the box finds. herdr-core lets it go at once from an empty box, unless it's `stuck`, when only
// Ctrl+U or the end of its time does. Gives back all that happened, in order.
const sending = async (looks, { stuck = false, during = () => {}, at = () => {}, slow = 0, listed = true } = {}) => {
  const did = [];
  let now = Date.now(),
    release = () => {},
    slept = 0;
  const { now: real } = Date;
  Date.now = () => now;
  host.reset({
    terminals: listed ? [{ address: "t1", status: "idle", turn: 3 }] : [],
    arrived: () => "no", // As Claude Code's own notes say of one that was held.
    hc: (args, options) => {
      did.push(args[0]);
      if (args[0] !== "send" || !stuck) return Promise.resolve(ok);
      return new Promise((resolve, reject) => {
        const ends = now + options.timeout;
        release = (freed) => (freed ? resolve(ok) : now >= ends && reject(new Error("too long")));
      });
    },
    boxes: () => {
      const box = looks.length > 1 ? looks.shift() : looks[0];
      did.push(box);
      during();
      return box;
    },
  });
  const cx = {
    spawn: (fn) => void fn(cx),
    sleep: async (ms) => {
      now += ms;
      at((slept += ms), did);
      await new Promise((resolve) => setImmediate(resolve));
      if (host.ran.length && stuck) {
        stuck = false;
        release(true);
      } else release(false);
    },
  };
  try {
    // What it says is asked for again before it goes, which can take `slow` ms.
    const says = () => ((now += slow), "10b");
    await deliver({ address: "t1", chat: "90001 a" }, slow ? says : "10b", cx);
    return { did, pressed: host.ran, held: isHeld("t1", 1) };
  } catch (e) {
    return { did, pressed: host.ran, held: isHeld("t1", 1), why: e.message };
  } finally {
    Date.now = real;
  }
};
// Two messages, the second `apart` ms behind, to a box that `shows` this until the first is in. `back` is what's in it a moment after that, till it's sent
// 20 seconds later. Gives what each found as it went in, and when.
const inARow = async (shows, back, apart, { during = () => {}, takes = 400 } = {}) => {
  let now = Date.now(),
    box = shows;
  globalThis.tcSendWent.clear(); // The time before was just now.
  const from = now,
    went = [],
    timers = [],
    { now: real } = Date;
  Date.now = () => now;
  const cx = {
    spawn: (fn) => void fn(cx),
    sleep: (ms) => new Promise((done) => timers.push({ at: now + ms, done })),
  };
  host.reset({
    terminals: [{ address: "t1", status: "idle", turn: 3 }],
    arrived: () => "no",
    boxes: () => box,
    hc: async (args) => {
      if (args[0] !== "send") return ok;
      during();
      await cx.sleep(700);
      went.push([args[2], box, now - from]);
      void cx.sleep(takes).then(() => (box = back));
      void cx.sleep(20_000).then(() => (box = "empty"));
      return ok;
    },
  });
  try {
    const to = { address: "t1", chat: "90001 a" };
    let left = 2;
    for (const [words, ms] of [
      ["first", 0],
      ["second", apart],
    ])
      void cx
        .sleep(ms)
        .then(() => deliver(to, words, cx))
        .finally(() => left--);
    while (left && now < from + 60_000) {
      for (let i = 0; i < 30; i++) await new Promise((done) => setImmediate(done));
      timers.sort((a, b) => a.at - b.at);
      const next = timers.shift();
      if (!next) continue;
      now = Math.max(now, next.at);
      next.done();
    }
    return went;
  } finally {
    Date.now = real;
  }
};
// Claude Code has a draft that's put away back in its box right after a message, so the next one would go in behind it, and send it.
test("the second of two messages waits for a draft you put away, which the first brings back", async () => {
  for (const apart of [0, 250, 600, 900, 1500, 3000]) {
    const went = await inARow("stashed", "draft", apart);
    assert.deepEqual(
      went.map(([words, box]) => [words, box]),
      [
        ["first", "stashed"],
        ["second", "empty"],
      ],
      `${apart} ms apart`,
    );
    assert.equal(went[0][2], 700, "the first isn't held up");
  }
});
test("the second waits for a draft that a busy computer brings back late, and not for good where it never comes", async () => {
  for (const takes of [900, 2000, 4000])
    assert.deepEqual(
      (await inARow("stashed", "draft", 250, { takes })).map(([words, box]) => [words, box]),
      [
        ["first", "stashed"],
        ["second", "empty"],
      ],
      `after ${takes} ms`,
    );
  const [, [words, , at]] = await inARow("stashed", "stashed", 250);
  assert.equal(words, "second");
  assert.ok(at < 8000, `it went after ${at} ms`);
});
test("a panel that looks at the box in between doesn't let the second one go", async () => {
  const went = await inARow("stashed", "draft", 100, { during: () => void boxOf("t1") });
  assert.deepEqual(went.at(-1).slice(0, 2), ["second", "empty"]);
});
test("two messages where no draft is put away don't wait for each other", async () => {
  for (const apart of [0, 250, 900])
    assert.deepEqual(await inARow("empty", "empty", apart), [
      ["first", "empty", 700],
      ["second", "empty", apart + 700],
    ]);
});
// It can't say whether a draft is put away, so it counts as if one were.
test("the second of two messages waits in a window that's too low to tell", async () => {
  for (const apart of [0, 250, 900]) {
    const went = await inARow("low", "draft", apart);
    assert.deepEqual(
      went.map(([words, box]) => [words, box]),
      [
        ["first", "low"],
        ["second", "empty"],
      ],
    );
  }
});

const CLEARS = ["terminal.send_key", { keys: "ctrl-u", terminal: "t1" }];
// A send pressed for nav, in t1, where `changes(looks)` says who's there by the time of each look at the box.
const pressedForNav = async (boxes, changes, id = "nav") => {
  const sent = [];
  let chat = { pid: 10, id },
    agent = true,
    looks = 0;
  host.reset({
    terminals: [{ address: "t1", name: "nav", status: "idle", turn: 1, program: { agent: true } }],
    chats: () => chat,
    boxes: () => {
      const now = changes(++looks);
      if (now !== undefined) ((chat = now), (agent = now?.agent ?? true));
      host.state.terminals = [{ ...host.state.terminals[0], program: { agent } }];
      return boxes[Math.min(looks, boxes.length) - 1];
    },
    hc: async (args) => (sent.push(args), ok),
  });
  const cx = { spawn() {}, sleep: async () => {} },
    to = { address: "t1", chat: chatAt("t1") };
  await to.chat;
  const why = await deliver(to, "words for nav", cx).then(
    () => null,
    (e) => e.message,
  );
  return { sent: sent.length, why };
};
const billing = { pid: 11, id: "billing" };
test("words held by a draft don't go to another agent that started there meanwhile", async () => {
  // As it was seen: nav is closed while its draft holds them, and billing starts in its terminal.
  const { sent, why } = await pressedForNav(["draft", "draft", "empty"], (looks) =>
    looks === 3 ? billing : undefined,
  );
  assert.equal(sent, 0);
  assert.equal(why, "the chat it was for isn't in that terminal any more");
  assert.deepEqual(await pressedForNav(["draft", "draft", "empty"], () => {}), { sent: 1, why: null });
});
test("nor with an empty box, to a chat that /clear began, or to one nothing can tell", async () => {
  const gone = "the chat it was for isn't in that terminal any more";
  for (const [now, why] of [
    [billing, gone],
    [{ pid: 10, id: "cleared" }, gone],
    [{ pid: 10, id: null }, gone], // Claude Code always says which, while it's there.
    [{ pid: 12, id: null, agent: false }, "no agent is running there any more, only a shell"],
    [null, "nothing here can tell which chat is in that terminal"],
  ])
    assert.deepEqual(await pressedForNav(["empty"], () => now), { sent: 0, why });
  // It began another chat, and its own file can't be read just then.
  const why = "nothing here can tell which chat is in that terminal";
  assert.deepEqual(await pressedForNav(["empty"], () => ({ pid: 10, id: "?" })), { sent: 0, why });
  assert.deepEqual(await pressedForNav(["empty"], () => ({ pid: 10, id: "cleared" }), "?"), { sent: 0, why });
  assert.deepEqual(await pressedForNav(["empty"], () => {}, null), { sent: 1, why: null }, "another agent has no file");
});
test("a look that never ends, as in a panel that reloads, holds up no send after it", async () => {
  // Herdr leaves what a reloaded panel waited for without an end, and the next panel presses Send to the same terminal.
  const sent = [],
    there = { pid: 10, id: "nav" };
  host.reset({ boxes: () => "empty", chats: () => "never", hc: async (args) => (sent.push(args), ok) });
  chatAt("t1");
  await new Promise((resolve) => setImmediate(resolve));
  host.state.chats = () => there;
  for (const mod of [await loadMod("../shared/deliver.js"), { chatAt, deliver }])
    await mod.deliver({ address: "t1", chat: mod.chatAt("t1") }, "words", { spawn() {}, sleep: async () => {} });
  assert.equal(sent.length, 2);
});
test("the chat of a session that just started is kept as soon as anything is known, and never another one's", async () => {
  const kept = async (...looks) => {
    const all = [];
    host.reset({ chats: () => (looks.length > 1 ? looks.shift() : looks[0]) });
    await chatOnceUp("t1", { sleep: async () => {} }, (chat) => all.push(chat));
    return all;
  };
  const up = { pid: 10, id: null };
  assert.deepEqual(await kept(null, up, up, { pid: 10, id: "fix" }), ["10 ", "10 fix"]);
  assert.deepEqual(await kept(up, billing), ["10 "]);
  assert.deepEqual(await kept(up), ["10 "], "another agent never says more");
  assert.deepEqual(await kept(null), []);
});
test("an empty box gets it at once, and nothing is pressed", async () => {
  assert.deepEqual(await sending(["empty"]), { did: ["empty", "send"], pressed: [], held: false });
});
test("an empty box that's still taken for a full one is cleared once, so it goes", async () => {
  const { did, pressed } = await sending(["empty"], { stuck: true });
  assert.deepEqual([did, pressed], [["empty", "send", "empty"], [CLEARS]]);
});
test("a draft is never sent or touched: herdr-core gets nothing until it's gone, however long that takes", async () => {
  const said = [];
  const { did, pressed, held } = await sending([...Array(60).fill("draft"), "empty"], {
    at: () => said.push(isHeld("t1", 1)),
  });
  assert.deepEqual(
    [did.indexOf("send"), did.filter((one) => one === "send").length, pressed, held],
    [61, 1, [], false],
  );
  assert.ok(said.length && said.every(Boolean), "and it's said to wait for the draft all the while");
});
test("Send both now takes nothing back in an editor opened right after its keys", async () => {
  let box = "draft",
    now = Date.now();
  const { now: real } = Date;
  Date.now = () => now;
  globalThis.tcSendWaits.clear();
  host.reset({ terminals: [{ address: "t1", status: "idle", turn: 3 }], boxes: () => box, hc: async () => ok });
  const turn = () => new Promise((resolve) => setImmediate(resolve)),
    cx = { spawn: (fn) => void fn(cx), sleep: turn },
    pressed = () => host.ran.filter(([command]) => command === "terminal.send_key").map(([, { keys }]) => keys),
    // Getting the words ready takes 300 ms, once the keys are in.
    says = () => {
      if (pressed().length && box === "draft") {
        now += 300;
        box = "editor";
      }
      return "10b";
    };
  try {
    const sent = deliver({ address: "t1", chat: "90001 a" }, says, cx);
    for (let i = 0; i < 40; i++) await turn();
    await sendBoth("t1", 1, cx);
    assert.match(
      bothFailed("t1", 1),
      /^Couldn't send both: what you typed is open in an editor there\. Close that first/,
    );
    assert.ok(pressed().includes("ctrl-end"));
    assert.ok(!pressed().includes("backspace"), "it would take letters of the draft");
    box = "empty";
    await sent;
  } finally {
    Date.now = real;
  }
});
test("a session missing from Herdr's list still holds a message while an editor is open there", async () => {
  const { did } = await sending([...Array(30).fill("editor"), "empty"], { listed: false });
  assert.deepEqual([did.indexOf("send"), did.filter((one) => one === "send").length], [31, 1]);
  const { did: closed } = await sending(["editor", "gone"], { listed: false });
  assert.deepEqual(closed, ["editor", "gone", "send"], "one that has closed is left to hc, which says so");
});
test("it looks once more where getting the words ready took a while", async () => {
  const { did } = await sending(["empty", "editor", "editor", "empty"], { slow: 1000 });
  assert.deepEqual([did.at(-1), did.at(-2), did.filter((one) => one === "send").length], ["send", "empty", 1]);
  assert.ok(did.lastIndexOf("editor") > 1, "it went round again");
});
// The second look takes a while too, and what it says and whose chat it is can change in that.
test("what changes during that last look counts as well", async () => {
  const cases = [
    [{ chat: "cleared" }, /the chat it was for isn't in that terminal any more/],
    [{ words: null }, /it changed while it waited/],
    [{ words: "11b" }, null],
  ];
  for (const [change, why, during] of cases.flatMap((one) => [2, 3].map((look) => [...one, look]))) {
    let now = Date.now(),
      chat = "a",
      words = "10b",
      looks = 0;
    const sent = [],
      { now: real } = Date;
    Date.now = () => now;
    host.reset({
      terminals: [{ address: "t1", status: "idle", turn: 3 }],
      chats: () => ({ pid: 90001, id: chat }),
      hc: async (args) => (args[0] === "send" && sent.push(args[2]), ok),
      boxes: async () => {
        if (++looks > 1) {
          // On a busy computer, so all that's quicker is long over.
          for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
          now += 600;
          if (looks === during) ({ chat = chat, words = words } = { ...{ chat, words }, ...change });
        }
        return "empty";
      },
    });
    let slow = 300;
    const says = async () => {
      now += slow;
      slow = 0;
      // As long as the look that goes on beside it.
      const was = words;
      await null;
      return was;
    };
    const cx = { spawn() {}, sleep: async (ms) => void (now += ms) };
    try {
      const went = deliver({ address: "t1", chat: "90001 a" }, says, cx);
      // One with fewer looks than that has gone before anything changed.
      const how = await went.then(
        () => null,
        (e) => e.message,
      );
      if (looks < during) assert.equal(how, null);
      else if (why) assert.match(how, why);
      else assert.equal(how, null);
    } finally {
      Date.now = real;
    }
    assert.deepEqual(sent, looks < during ? ["10b"] : why ? [] : ["11b"], JSON.stringify([change, during]));
  }
});
test("Herdr's own hc, where ours can't start, gets nothing for an editor opened meanwhile", async () => {
  let box = "empty",
    now = Date.now(),
    calls = 0;
  const sent = [],
    { now: real } = Date;
  Date.now = () => now;
  host.reset({
    terminals: [{ address: "t1", status: "idle", turn: 3 }],
    boxes: () => box,
    hc: async (args, how) => {
      if (args[0] !== "send") return ok;
      if (!how) return (sent.push(box), ok);
      if (++calls === 1) box = "editor";
      throw new Error("not found");
    },
  });
  const cx = {
    spawn() {},
    sleep: async (ms) => {
      now += ms;
      if (++waited === 40) box = "empty";
    },
  };
  let waited = 0;
  try {
    await deliver({ address: "t1", chat: "90001 a" }, "10b", cx);
  } finally {
    Date.now = real;
  }
  assert.deepEqual(sent, ["empty"]);
});
test("a draft begun once it's on its way stops it before herdr-core would paste it behind that", async () => {
  const { did, pressed } = await sending(["empty", ...Array(20).fill("draft"), "empty"], { stuck: true });
  assert.deepEqual(did.slice(0, 3), ["empty", "send", "draft"]);
  assert.equal(did.filter((one) => one === "send").length, 2, "and it goes once the draft has");
  assert.deepEqual(pressed, [CLEARS]);
});
test("a look that fails never lets one go past a draft that was seen, nor does a first one that fails", async () => {
  for (const looks of [
    ["draft", "unknown", "draft", "unknown", "unknown", "unknown", "unknown", "draft", "empty"],
    ["unknown", "draft", "empty"],
    ["draft", "none", "none", "empty"],
  ]) {
    const { did } = await sending([...looks]);
    assert.deepEqual([did.indexOf("send") > did.lastIndexOf("draft"), did[did.indexOf("send") - 1]], [true, "empty"]);
  }
});
test("a turn that began about something else, while a draft held it, isn't taken for its arrival", async () => {
  const { did } = await sending(["empty", ...Array(20).fill("draft"), "empty"], {
    stuck: true,
    at: (_, did) => did.includes("draft") && (host.state.terminals[0].turn = 4),
  });
  assert.equal(did.filter((one) => one === "send").length, 2);
});
test("a draft begun on the way still holds it when a menu then hides the box", async () => {
  const { did } = await sending(["empty", ...Array(13).fill("draft"), ...Array(5).fill("covered"), "empty"], {
    stuck: true,
  });
  const second = did.lastIndexOf("send");
  assert.deepEqual([did.filter((one) => one === "send").length, did[second - 1]], [2, "empty"]);
});
test("one that went but was slow to say so isn't sent again", async () => {
  const { did, pressed } = await sending(["empty"], {
    stuck: true,
    during: () => (host.state.terminals[0].status = "blocked"), // So no key frees it, and its time runs out.
    at: (_, did) => did.includes("send") && (host.state.arrived = () => "yes"),
  });
  assert.deepEqual([did.filter((one) => one === "send").length, pressed], [1, []]);
});
test("one that hung where nothing can tell whether it arrived isn't sent again, whatever its turn says, and says so", async () => {
  for (const turn of [3, 4]) {
    const { did, why } = await sending(["empty"], {
      stuck: true,
      during: () => {
        host.state.terminals[0].status = "blocked"; // So no key frees it, and its time runs out.
        host.state.arrived = () => "unknown";
      },
      at: (_, did) => did.includes("send") && (host.state.terminals[0].turn = turn),
    });
    assert.equal(did.filter((one) => one === "send").length, 1);
    assert.match(why, /^it may have arrived already/);
  }
});
// A draft seen meanwhile can have been begun after it was in, so it doesn't say that herdr-core held it.
test("nor one that hung while you began your next draft", async () => {
  const { did, why } = await sending(["empty", "draft", "draft", "draft", "empty"], {
    stuck: true,
    during: () => {
      host.state.terminals[0].status = "blocked";
      host.state.arrived = () => "unknown";
    },
  });
  assert.equal(did.filter((one) => one === "send").length, 1);
  assert.match(why, /^it may have arrived already/);
});
test("one that another window took over during the last look isn't sent by this one too", async () => {
  for (const isBoth of [false, true]) {
    const went = [];
    let isOurs = true,
      box = isBoth ? "draft" : "empty";
    globalThis.tcSendWaits.clear();
    host.reset({
      terminals: [{ address: "t1", status: "idle", turn: 3 }],
      boxes: () => box,
      // Ours can't start, so it looks who's there once more and has Herdr's own send it.
      hc: async (args, how) => {
        if (args[0] !== "send") return ok;
        if (!how) return (went.push(args[2]), ok);
        host.state.looks = async () => {
          isOurs = false;
          return { ...ok, stdout: JSON.stringify({ state: "live", foreground: { pid: 90001 } }) };
        };
        throw new Error("not found");
      },
    });
    const cx = { spawn: (fn) => void fn(cx), sleep: () => new Promise((resolve) => setImmediate(resolve)) },
      sent = deliver({ address: "t1", chat: "90001 a" }, "10b", cx, null, null, () => isOurs).then(
        () => "sent",
        (e) => e.message,
      );
    if (isBoth) {
      for (let i = 0; i < 40; i++) await new Promise((resolve) => setImmediate(resolve));
      await sendBoth("t1", 1, cx);
      box = "empty";
    }
    assert.equal(await sent, "another window sends it now");
    assert.deepEqual(went, [], isBoth ? "with Send both now" : "alone");
  }
});
test("one Herdr's own `hc` was stopped at is looked up before it counts as not sent", async () => {
  const { now: real } = Date,
    ends = {};
  for (const said of ["yes", "no", "unknown"]) {
    let now = real(),
      calls = 0;
    Date.now = () => now;
    host.reset({
      terminals: [{ address: "t1", status: "idle", turn: 3 }],
      boxes: () => "empty",
      hc: () => {
        now += calls++ ? 30_000 : 5; // Ours can't start.
        return Promise.reject(new Error(calls > 1 ? "timed out" : "not found"));
      },
      arrived: () => said,
    });
    const cx = {
      spawn() {}, // Its looks at the box take no time here.
      sleep: async (ms) => ((now += ms), new Promise((resolve) => setImmediate(resolve))),
    };
    try {
      await deliver({ address: "t1", chat: "90001 a" }, "10b", cx);
      ends[said] = "sent";
    } catch (e) {
      ends[said] = e.message;
    }
    ends[said] = [ends[said], calls];
  }
  Date.now = real;
  assert.deepEqual(ends, { yes: ["sent", 2], no: ["timed out", 2], unknown: [ends.unknown[0], 2] });
  assert.match(ends.unknown[0], /^it may have arrived already/);
});
test("a turn that began about something else isn't taken for its arrival where the session can be read", async () => {
  const sends = async (said) => {
    const { did } = await sending(["empty"], {
      stuck: true,
      during: () => {
        // Nothing frees it the first time.
        host.state.terminals[0].status = "blocked";
        host.state.arrived = () => said;
      },
      at: (_, did) => {
        if (did.includes("send")) host.state.terminals[0].turn = 4;
        if (did.filter((one) => one === "send").length > 1) host.state.terminals[0].turn = 5;
        if (did.filter((one) => one === "send").length > 1) host.state.arrived = () => "yes";
      },
    });
    return did.filter((one) => one === "send").length;
  };
  assert.deepEqual([await sends("yes"), await sends("no")], [1, 2]);
});
test("a draft left there for ten minutes gives up with why, and nothing went", async () => {
  const { did, why, held } = await sending(["draft"]);
  assert.deepEqual([did.includes("send"), held], [false, false]);
  assert.match(why, /words of yours were waiting there/);
});
test("a session in no open tab, which takes no keys, still gets it once herdr-core lets go", async () => {
  host.refuse = () => true;
  try {
    const { did, why } = await sending([...Array(20).fill("empty"), "draft", "empty"], {
      stuck: true,
      during: () => (host.state.arrived = () => "no"),
    });
    assert.ok(did.filter((one) => one === "empty").length > 15, "and it goes on looking");
    assert.match(why, /ten minutes/);
  } finally {
    host.refuse = null;
  }
});
test("a draft is said to hold one even with an old note of it, or once another send there took the note away", async () => {
  const said = [];
  await sending([...Array(9).fill("draft"), "empty"], {
    at: (slept) => {
      if (slept === 250) host.state.shared["tc.send.drafts"] = { t1: Date.now() - 660_000 };
      if (slept === 9250) host.state.shared["tc.send.drafts"] = {};
      if (slept === 6500 || slept === 12_500) said.push(isHeld("t1", 1));
    },
  });
  assert.deepEqual(said, [true, true]);
});
test("nothing is pressed at a prompt", async () => {
  const { pressed } = await sending(["empty"], {
    stuck: true,
    during: () => (host.state.terminals[0].status = "blocked"),
  });
  assert.deepEqual(pressed, []);
});

// An agent that quits leaves its terminal at a shell, which would run the words.
const SHELL = { name: "pwsh", shell: true, agent: false };
test("nothing is typed into a shell its agent left behind, also where it quits while a draft holds the words up", async () => {
  for (const quits of [0, 5]) {
    let looks = 0;
    const { did, why } = await sending([...Array(9).fill("draft"), "empty"], {
      during: () => {
        if (looks++ >= quits) host.state.terminals[0].program = SHELL;
      },
    });
    assert.equal(did.includes("send"), false);
    assert.match(why, /no agent is running there/);
  }
});

// Some that wait for a draft in t1, and Send both now. `look` holds up a look at the box, as a busy computer does, and `reply` is what
// `hc send` comes back with.
const KEYS = ["end", "ctrl-end", "ctrl-j", "ctrl-j", "space", "ctrl-u"];
const both = async (
  all,
  {
    look = () => {},
    reply = () => ok,
    status = "idle",
    after = 1000,
    noKeys = false,
    during = () => {},
    keyed = () => {},
    offPath = false,
    later: takes = 0,
    arrived = () => "unknown",
    dies = false,
    chats = null,
    lookTakes = 0,
    sendTakes = 0,
    box = "draft",
  } = {},
) => {
  const did = [],
    { now: real } = Date;
  let now = 1_798_000_000_000,
    over = false;
  Date.now = () => now;
  globalThis.tcSendWaits.clear();
  host.reset({
    terminals: [{ address: "t1", status, turn: 3, program: { key: "claude", agent: true } }],
    hc: async (args, how) => {
      if (offPath && how && args[0] === "send") throw new Error("no such program");
      did.push(args[0] === "send" ? args[2] : args.slice(2).join(" "));
      if (offPath && args[0] === "send") {
        now += 30_000;
        throw new Error("timed out");
      }
      if (args[0] !== "send") {
        keyed();
        return ok;
      }
      now += takes;
      during();
      if (sendTakes && did.filter((what) => what === args[2]).length === 1) {
        box = "empty"; // The draft went with the keys, and what waits sees that.
        now += sendTakes;
        for (let i = 0; i < 400; i++) await new Promise((resolve) => setImmediate(resolve));
      }
      // As `exec` ends one that has run for its whole time.
      const is = reply();
      if (is !== "slow") return is;
      now += 41_000;
      throw new Error("timed out");
    },
    boxes: () => {
      const waits = look();
      if (typeof waits === "string") return waits;
      return waits ? waits.then(() => box) : box;
    },
    arrived: (_address, _since, words) => arrived(words, did),
    ...(chats && { chats: () => chats(did) }),
  });
  host.refuse = (command, args) => {
    if (command !== "terminal.send_key") return false;
    if (noKeys) return true;
    did.push(args.keys);
    return false;
  };
  const cx = {
    spawn: (fn) => void fn(cx),
    // It's over for all of them at the end, with the draft sent by hand.
    sleep: (ms) => new Promise((resolve) => setImmediate(() => ((now += over ? 4000 : Math.min(ms, 100)), resolve()))),
  };
  const went = all.map(({ words, more = null, chat = "90001 a" }) =>
    deliver({ address: "t1", chat }, words, cx, null, more).then(
      () => did.push(`${words} is done`),
      (e) => did.push(`${words} failed: ${e.message}`),
    ),
  );
  const turns = async (n = 40) => {
    for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  await turns();
  now += after;
  if (lookTakes)
    // Whatever waits has its turns meanwhile.
    host.state.looks = async () => {
      host.state.looks = null;
      for (let i = 0; i < 40; i++) await new Promise((resolve) => setImmediate(resolve));
      now += lookTakes;
      for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve)); // What waits is awake again first.
      const { pid } = host.state.chats?.() ?? { pid: 90001 };
      return { ...ok, stdout: JSON.stringify({ state: "live", foreground: { pid } }) };
    };
  const press = sendBoth("t1", 1, cx),
    twice = sendBoth("t1", 1, cx);
  if (dies) (await turns(4), (now += 130_000));
  else await Promise.all([press, twice]);
  await turns(6);
  const at = did.slice(),
    why = bothFailed("t1", 1);
  box = "empty";
  await turns(200);
  over = true;
  await Promise.all(went);
  Date.now = real;
  host.refuse = null;
  return { did: at, why, later: did.slice(at.length) };
};
test("Send both now takes nothing along that was meant for another chat than the one your draft is for", async () => {
  // As it can be: 10b waited for nav, nav was closed, and billing has started there, with a draft and an answer of its own.
  const left = "the chat it was for isn't in that terminal any more",
    forBilling = { words: "11a", chat: "11 billing" },
    one = await both([{ words: "10b", chat: "10 nav" }, forBilling], { chats: () => billing });
  assert.deepEqual(
    one.did.filter((what) => !what.startsWith("10b")),
    [...KEYS, "11a", "11a is done"],
  );
  assert.ok([...one.did, ...one.later].includes(`10b failed: ${left}`), "it's back with you at once");
  const alone = await both([{ words: "10b", chat: "10 nav" }], { chats: () => billing });
  assert.deepEqual([...alone.did, ...alone.later], [`10b failed: ${left}`], "no key goes into billing's box");
  assert.match(alone.why, /^Couldn't send both: the chat it was for/);
});
test("one for another chat never counts as sent, however long the look at who's there takes", async () => {
  const { did, later } = await both(
    [
      { words: "10b", chat: "10 nav" },
      { words: "11a", chat: "11 billing" },
    ],
    { chats: () => billing, lookTakes: 900 },
  );
  assert.ok(![...did, ...later].includes("10b is done"), "nobody got it");
  assert.ok([...did, ...later].includes("10b failed: the chat it was for isn't in that terminal any more"));
  assert.equal([...did, ...later].filter((what) => what === "11a").length, 1);
});
test("a message waits while your draft is open in an editor or under a menu, and Send both now types nothing there", async () => {
  for (const [box, says] of [
    ["editor", /^Couldn't send both: what you typed is open in an editor there\. Close that first/],
    ["covered", /^Couldn't send both: something is open over its box there\. Close that first/],
  ]) {
    const { did, why, later } = await both([{ words: "10b" }], { box });
    assert.deepEqual(did, [], box);
    assert.match(why, says);
    assert.deepEqual(
      later.filter((what) => what.startsWith("10b")),
      ["10b", "10b is done"],
      "and it goes once the box is empty",
    );
  }
});
test("a message to a session at a prompt comes straight back, since typing would answer that", async () => {
  const { did, why } = await sending(["blocked"]);
  assert.deepEqual(did, ["blocked"]);
  assert.match(why, /^it's waiting on a prompt\. Answer it there, then send again/);
});
test("Send both now looks again after a look that failed, and types nothing where none works", async () => {
  // The first look is the waiting message's own.
  const after = (...looks) => {
    let n = 0;
    return () => looks[n++] ?? looks.at(-1);
  };
  const blind = await both([{ words: "10b" }], { look: after("draft", "unknown") });
  assert.deepEqual(blind.did, []);
  assert.match(blind.why, /^Couldn't send both: Herdr couldn't see what's open there\. Press it again/);
  const again = await both([{ words: "10b" }], { look: after("draft", "unknown", "draft") });
  assert.deepEqual(again.did, [...KEYS, "10b", "10b is done"]);
});
test("a look the computer slept through ends the press, and what waited still goes once", async () => {
  const { did, why, later } = await both([{ words: "10b" }], { lookTakes: 130_000 });
  assert.match(why ?? "", /it took too long\. Press it again/);
  assert.ok(!did.includes("ctrl-u"), "no key goes in");
  assert.equal([...did, ...later].filter((what) => what === "10b").length, 1);
});
test("a slow send after a slow look isn't sent again by what waited for it", async () => {
  // The look takes 100 s, as when the computer sleeps, and the send 35: together more than what waits gives one press.
  const { did, later } = await both([{ words: "10b" }], { lookTakes: 100_000, sendTakes: 35_000, arrived: () => "no" });
  assert.equal([...did, ...later].filter((what) => what === "10b").length, 1);
  assert.ok([...did, ...later].includes("10b is done"));
});
test("one that starts while the keys go in gets no words, and nothing is taken back out of its box", async () => {
  const { did, why, later } = await both([{ words: "10b", chat: "10 nav" }], {
    chats: (did) => (did.includes("ctrl-u") ? billing : { pid: 10, id: "nav" }),
  });
  assert.deepEqual(did, KEYS);
  assert.match(why, /the chat it was for isn't in that terminal any more\.$/);
  assert.deepEqual(later, ["10b failed: the chat it was for isn't in that terminal any more"]);
});
test("Send both now sends your draft and all that waits as one message, once, with the keys pressed as you would", async () => {
  const { did, why, later } = await both([
    { words: "10b", more: async () => ({ words: "11a", back() {} }) },
    { words: "a comment" },
  ]);
  assert.deepEqual(did, [...KEYS, "10b\n\n11a\n\na comment", "10b is done", "a comment is done"]);
  assert.deepEqual([why, later], [null, []]);
});
test("one that went though `hc` was too slow to say so isn't sent again, and one that didn't go still waits", async () => {
  const all = [{ words: "10b", more: async () => ({ words: "11a", back() {} }) }];
  const went = await both(all, { reply: () => "slow", arrived: () => "yes" });
  assert.deepEqual([went.did, went.why, went.later], [[...KEYS, "10b\n\n11a", "10b is done"], null, []]);
  let slow = true;
  const not = await both([{ words: "10b" }], {
    reply: () => (slow ? ((slow = false), "slow") : ok),
    arrived: () => "no",
  });
  assert.deepEqual(not.did, [...KEYS, "10b"], "and nothing is taken out of the box, since you typed there since");
  assert.match(not.why, /you typed there again/);
  assert.deepEqual(not.later, ["10b", "10b is done"]);
});
test("where the panel you pressed it in went in the middle, what the session got decides", async () => {
  for (const come of ["yes", "no"]) {
    let back = 0,
      first = true;
    const { did, later } = await both([{ words: "10b", more: async () => ({ words: "11a", back: () => back++ }) }], {
      dies: true,
      reply: () => (first ? ((first = false), new Promise(() => {})) : ok),
      arrived: () => come,
    });
    const sent = [...did, ...later].filter((one) => !KEYS.includes(one));
    assert.deepEqual(sent, come === "yes" ? ["10b\n\n11a", "10b is done"] : ["10b\n\n11a", "10b", "10b is done"]);
    assert.equal(back, come === "yes" ? 0 : 1);
  }
});
const once = (reply) => {
  let first = true;
  return () => (first ? ((first = false), reply) : ok);
};
const BUSY = () => {
  throw new Error("too busy to look");
};
test("where nothing can tell whether it arrived it's never sent again nor taken for sent: you're asked to look", async () => {
  for (const arrived of [() => "unknown", BUSY])
    for (const how of [
      { reply: once("slow") },
      // Something else that begins there meanwhile says nothing of it.
      { reply: once("slow"), during: () => (host.state.terminals[0].turn = 4) },
      { reply: once(new Promise(() => {})), dies: true },
    ]) {
      const { did, why, later } = await both([{ words: "10b" }], { ...how, arrived }),
        all = [...did, ...later].filter((one) => !KEYS.includes(one));
      assert.deepEqual(all, ["10b", "10b failed: it may have arrived already. Look there before you send it again"]);
      if (!how.dies) assert.match(why, /^Couldn't send both: it may have arrived already/);
    }
});
test("it's the same where `hc` isn't on the path, and Herdr's own way of starting it runs out of time", async () => {
  for (const [come, all] of [
    ["yes", ["10b", "10b is done"]],
    ["unknown", ["10b", "10b failed: it may have arrived already. Look there before you send it again"]],
  ]) {
    const { did, later } = await both([{ words: "10b" }], { offPath: true, arrived: () => come });
    assert.deepEqual(
      [...did, ...later].filter((one) => !KEYS.includes(one)),
      all,
    );
  }
});
test("an agent that quits while the keys go in leaves a shell that gets no words", async () => {
  const { did, why } = await both([{ words: "rm things" }], {
    noKeys: true,
    keyed: () => (host.state.terminals[0].program = SHELL),
  });
  assert.equal(did.includes("rm things"), false);
  assert.match(why, /no agent is running there/);
});
test("a send whose panel went in the middle doesn't count as held for ever", async () => {
  host.reset({
    terminals: [{ address: "t1", status: "idle", turn: 3 }],
    hc: () => new Promise(() => {}),
    boxes: () => "empty",
  });
  globalThis.tcSendHolds.clear();
  const real = Date.now;
  Date.now = () => 1_797_999_900_000; // Before the press below, by longer than a send takes.
  void deliver({ address: "t1", chat: "90001 a" }, "10b", { spawn() {}, sleep: () => new Promise(() => {}) });
  await until(() => globalThis.tcSendHolds.size);
  Date.now = real;
  const { did, why } = await both([]);
  assert.deepEqual(did, []);
  assert.match(why, /Herdr was updated while it waited/);
});
test("what you typed since the press is never taken back out, and it says that a blank line is left", async () => {
  const fails = { code: 1, stdout: "", stderr: '{"error":{"message":"it broke"}}' };
  for (const how of [{ later: 3000 }, { noKeys: true }]) {
    const { did, why } = await both([{ words: "10b" }], { ...how, reply: once(fails) });
    assert.equal(
      did.some((one) => one.includes("backspace")),
      false,
    );
    assert.equal(why, "Couldn't send both: it broke. What you typed has a blank line at its end now.");
  }
});
test("one that has gone is never taken along by a later press", async () => {
  await both([{ words: "10b" }]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(globalThis.tcSendWaits.size, 0);
});
test("one in no open tab, which takes no keys like that, gets them from hc", async () => {
  const { did } = await both([{ words: "10b" }], { noKeys: true });
  assert.deepEqual(did, ["end ctrl+end ctrl+j ctrl+j space ctrl+u", "10b", "10b is done"]);
});
test("where it can't send both the draft is as it was, it says why, and what waited still goes later, once", async () => {
  let fails = true,
    back = 0;
  const { did, why, later } = await both([{ words: "10b", more: async () => ({ words: "11a", back: () => back++ }) }], {
    reply: () => (fails ? ((fails = false), { code: 1, stdout: "", stderr: '{"error":{"message":"it broke"}}' }) : ok),
  });
  assert.deepEqual(did, [...KEYS, "10b\n\n11a", "backspace", "backspace"]);
  assert.equal(why, "Couldn't send both: it broke.");
  assert.equal(back, 1);
  assert.deepEqual(later, ["10b", "10b is done"]);
});
test("nothing that could answer a prompt is typed into a session with one", async () => {
  const { did, why } = await both([{ words: "10b" }], { status: "blocked" });
  assert.deepEqual(did, []);
  assert.match(why, /waiting on a prompt/);
});
test("after an update that cut what waits off, the draft is left alone and the button says why", async () => {
  const { did, why } = await both([]);
  assert.deepEqual(did, []);
  assert.match(why, /^Couldn't send both: Herdr was updated while it waited/);
});
test("one that went by itself isn't taken along by the next Send both now", async () => {
  const real = Date.now,
    texts = [];
  let box = "draft",
    now = real();
  Date.now = () => now;
  host.reset({
    terminals: [{ address: "t1", status: "idle", program: { agent: "claude" }, turn: 1 }],
    hc: async (args) => {
      if (args[0] === "send") texts.push(args[2]);
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  host.state.boxes = () => box;
  const cx = {
    spawn: (fn) => void fn(cx),
    sleep: (ms) => new Promise((resolve) => setImmediate(() => ((now += Math.min(ms, 50)), resolve()))),
  };
  const first = deliver({ address: "t1", chat: "90001 a" }, "10b", cx);
  await until(() => globalThis.tcSendWaits.size);
  box = "empty";
  await first;
  box = "draft";
  const second = deliver({ address: "t1", chat: "90001 a" }, "11a", cx);
  await until(() => [...globalThis.tcSendWaits].some((one) => one.words === "11a"));
  await sendBoth("t1", 1, cx);
  await second;
  Date.now = real;
  assert.deepEqual(texts, ["10b", "11a"]);
});
test("Send both now types nothing into a shell its agent left behind", async () => {
  host.reset({ terminals: [{ address: "t1", status: "idle", program: SHELL }] });
  await sendBoth("t1", 1);
  assert.deepEqual(host.ran, []);
  assert.match(bothFailed("t1", 1), /no agent is running there/);
  assert.equal(bothFailed("t1", Date.now() + 1), null, "nor is that told of one sent since");
});

test("what a key would send never reaches a terminal with the words", () => {
  assert.equal(keyless("one\r\ntwo\n\tthree é 🙂"), "one\ntwo\n\tthree é 🙂");
  const esc = String.fromCharCode(27);
  assert.equal(keyless(`a${esc}[201~\rrm -rf x\u0003b\u009b`), "a [201~\nrm -rf x b ");
});

// What a comment says can change during any look or while another's close-up is cut, and the words that were there before would go.
const changing = async (does) => {
  const { now: real } = Date,
    texts = [];
  let now = real(),
    box = "draft";
  Date.now = () => now;
  globalThis.tcSendWaits.clear();
  host.reset({
    terminals: [{ address: "t1", status: "idle", program: { agent: "claude" }, turn: 1 }],
    boxes: () => box,
    hc: async (args) => (args[0] === "send" && texts.push(args[2]), ok),
  });
  const turns = async (n = 40) => {
      for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve));
    },
    cx = {
      spawn: (fn) => void fn(cx),
      sleep: (ms) => new Promise((resolve) => setImmediate(() => ((now += Math.min(ms, 50)), resolve()))),
    };
  try {
    const all = await does({
      cx,
      turns,
      empty: () => (box = "empty"),
      later: (ms) => (now += ms),
      goes: (says) =>
        deliver({ address: "t1", chat: "90001 a" }, says, cx).then(
          () => "sent",
          (e) => e.message,
        ),
    });
    return { texts, all };
  } finally {
    Date.now = real;
    host.state.looks = null;
  }
};
test("Send both now switches to a file if the comment grows while the first hc can't start", async () => {
  const long = "x".repeat(36000),
    files = [],
    tries = [];
  const { all } = await changing(async ({ cx, turns, goes }) => {
    let words = "short";
    host.state.hc = async (args) => {
      if (args[0] !== "send") return ok;
      tries.push(args[2]);
      if (tries.length > 1) return ok;
      words = long;
      throw new Error("no hc");
    };
    host.state.writeTextFile = async (_file, text) => {
      files.push(text);
    };
    host.state.exec = async (_cmd, [, verb]) => ({ ...ok, stdout: verb === "send-file" ? "sent" : "unknown" });
    const went = goes(() => words);
    await turns();
    await sendBoth("t1", 1, cx);
    assert.equal(bothFailed("t1", 1), null);
    return went;
  });
  assert.equal(all, "sent");
  assert.equal(tries.length, 1, "the longer message must not go on the command line");
  assert.equal(tries[0], "short");
  assert.deepEqual(files, [long]);
});
// Deleting the file a long one went in can take a slow disk a while, which has nothing to do with whether it went. Here that's longer than a press on
// Send both now may take, and then it said "it may have arrived already" of one that had.
for (const isBoth of [false, true])
  test(`a long message ${isBoth ? "sent along with a draft " : ""}counts as sent before its file is deleted`, async () => {
    const { unlink } = fsp,
      deletes = [];
    fsp.unlink = async (file) => {
      deletes.push(file);
      for (let i = 0; i < 3000; i++) await new Promise((resolve) => setImmediate(resolve));
    };
    syncBuiltinESMExports();
    try {
      const { all } = await changing(async ({ cx, turns, goes, empty }) => {
        host.state.writeTextFile = async () => {};
        host.state.exec = async (_cmd, [, verb]) => ({ ...ok, stdout: verb === "send-file" ? "sent" : "unknown" });
        if (!isBoth) empty();
        const went = goes("x".repeat(36000));
        await turns();
        if (isBoth) void sendBoth("t1", 1, cx);
        return isBoth ? went : Promise.race([went, turns(1000).then(() => "nothing yet")]);
      });
      assert.equal(all, "sent");
      assert.equal(deletes.length, 1);
    } finally {
      fsp.unlink = unlink;
      syncBuiltinESMExports();
    }
  });
// `edit` is done during the look at who's there after `skips` others.
const asItLooks = (edit, skips = 0) => {
  host.state.looks = async () => {
    if (!skips--) edit();
    return { ...ok, stdout: JSON.stringify({ state: "live", foreground: { pid: 90001 } }) };
  };
};
for (const [when, sets] of [
  ["another's close-up is cut", (edit, slow) => (slow.cut = edit)],
  ["it looks who's there", (edit) => asItLooks(edit, 1)],
])
  test(`Send both now sends a comment as it is once all is ready, also when it changes while ${when}`, async () => {
    for (const left of ["c1 as it is now", null]) {
      let c1 = "c1 as it was";
      const slow = { cut: null },
        { texts, all } = await changing(async ({ cx, turns, goes }) => {
          const went = [
            goes(async () => c1),
            goes(async () => {
              const { cut } = slow;
              slow.cut = null;
              if (cut) {
                await turns(3);
                cut();
              }
              return "on a picture";
            }),
          ];
          await turns();
          sets(() => (c1 = left), slow);
          await sendBoth("t1", 1, cx);
          return Promise.all(went);
        });
      assert.deepEqual(texts, [left ? `${left}\n\non a picture` : "on a picture"]);
      assert.deepEqual(all, [left ? "sent" : "it changed while it waited, so it stays yours to send", "sent"]);
    }
  });
test("a comment that changes while it's looked who's there goes as it is by then", async () => {
  let c1 = "c1 as it was";
  const { texts } = await changing(({ empty, goes }) => {
    empty();
    asItLooks(() => (c1 = "c1 as it is now"));
    return goes(async () => c1);
  });
  assert.deepEqual(texts, ["c1 as it is now"]);
});
test("one whose press ended before it asked what it says was never sent, so it goes on by itself", async () => {
  const { texts, all } = await changing(async ({ turns, goes, later, empty }) => {
    const went = goes(async () => "c1");
    await turns();
    const [one] = globalThis.tcSendWaits;
    one.by = { at: Date.now(), went: new Promise(() => {}) }; // Its panel closed right then.
    host.state.arrived = () => "unknown";
    await turns();
    later(130_000);
    await turns();
    empty();
    return went;
  });
  assert.deepEqual([texts, all], [["c1"], "sent"]);
});
