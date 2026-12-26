import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";
import { keyless } from "./send.js";

const { bothFailed, deliver, isHeld, sendBoth } = await loadMod("../shared/deliver.js");
const after = async (said, ms) => {
  const calls = [];
  let now = Date.now();
  host.reset({
    exec: async () => {
      throw new Error("not this one");
    },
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
    await deliver("t1", "10b", { spawn() {} });
    return { calls };
  } catch (e) {
    return { calls, why: e.message };
  } finally {
    Date.now = real;
  }
};
const ok = { code: 0, stdout: "", stderr: "" },
  args = ["send", "t1", "10b"];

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
const sending = async (looks, { stuck = false, during = () => {}, at = () => {} } = {}) => {
  const did = [];
  let now = Date.now(),
    release = () => {},
    slept = 0;
  const { now: real } = Date;
  Date.now = () => now;
  host.reset({
    terminals: [{ address: "t1", status: "idle", turn: 3 }],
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
    await deliver("t1", "10b", cx);
    return { did, pressed: host.ran, held: isHeld("t1", 1) };
  } catch (e) {
    return { did, pressed: host.ran, held: isHeld("t1", 1), why: e.message };
  } finally {
    Date.now = real;
  }
};
const CLEARS = ["terminal.send_key", { keys: "ctrl-u", terminal: "t1" }];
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
  const { did } = await sending(["empty", ...Array(13).fill("draft"), ...Array(5).fill("none"), "empty"], {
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
      spawn: (fn) => void fn(cx),
      sleep: async (ms) => ((now += ms), new Promise((resolve) => setImmediate(resolve))),
    };
    try {
      await deliver("t1", "10b", cx);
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
const until = async (there) => {
  for (let i = 0; i < 2000 && !there(); i++) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(there(), String(there));
};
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
  } = {},
) => {
  const did = [],
    { now: real } = Date;
  let now = 1_798_000_000_000,
    box = "draft",
    over = false;
  Date.now = () => now;
  globalThis.tcSendWaits.clear();
  host.reset({
    terminals: [{ address: "t1", status, turn: 3 }],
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
      // As `exec` ends one that has run for its whole time.
      const is = reply();
      if (is !== "slow") return is;
      now += 41_000;
      throw new Error("timed out");
    },
    boxes: () => {
      const waits = look();
      return waits ? waits.then(() => box) : box;
    },
    arrived: (_address, _since, words) => arrived(words, did),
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
  const went = all.map(({ words, more = null }) =>
    deliver("t1", words, cx, null, more).then(
      () => did.push(`${words} is done`),
      (e) => did.push(`${words} failed: ${e.message}`),
    ),
  );
  const turns = async (n = 40) => {
    for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  await turns();
  now += after;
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
test("Send both now sends your draft and all that waits as one message, once, with the keys pressed as you would", async () => {
  const { did, why, later } = await both([
    { words: "10b", more: async () => ({ words: "11a", back() {} }) },
    { words: "a comment" },
  ]);
  assert.deepEqual(did, [...KEYS, "10b\n\n11a\n\na comment", "10b is done", "a comment is done"]);
  assert.deepEqual([why, later], [null, []]);
});
test("it doesn't wait for a look at the box, which takes seconds on a busy computer", async () => {
  let ends = () => {};
  const held = new Promise((resolve) => (ends = resolve));
  let looks = 0;
  const { did } = await both([{ words: "10b" }], {
    look: () => (looks++ > 0 ? held : null),
  });
  ends();
  assert.deepEqual(did, [...KEYS, "10b", "10b is done"]);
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
  void deliver("t1", "10b", { spawn() {}, sleep: () => new Promise(() => {}) });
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
    assert.equal(why, "Couldn't send both: it broke. Your draft has a blank line at its end now.");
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
  const first = deliver("t1", "10b", cx);
  await until(() => globalThis.tcSendWaits.size);
  box = "empty";
  await first;
  box = "draft";
  const second = deliver("t1", "11a", cx);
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
