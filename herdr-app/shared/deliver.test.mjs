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
test("room that Send both now made for a send that was stopped isn't a yes to words typed since", async () => {
  const { did } = await sending(["empty", ...Array(30).fill("draft"), "empty"], {
    stuck: true,
    at: (slept) => {
      if (slept >= 8_000 && slept < 8_250) host.state.shared["tc.send.both"] = { t1: { at: Date.now(), ended: true } };
    },
  });
  assert.equal(did[did.indexOf("send", did.indexOf("send") + 1) - 1], "empty");
});
test("one that went but was slow to say so isn't sent again", async () => {
  const { did, pressed } = await sending(["empty"], {
    stuck: true,
    during: () => (host.state.terminals[0].status = "blocked"), // So no key frees it, and its time runs out.
    at: (_, did) => did.includes("send") && (host.state.terminals[0].turn = 4),
  });
  assert.deepEqual([did.filter((one) => one === "send").length, pressed], [1, []]);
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
test("Send both now lets the one that waits go, though the draft is still there", async () => {
  let asked = false;
  const { did } = await sending(["draft"], {
    at: (slept) => {
      if (slept < 5000 || asked) return;
      asked = true;
      sendBoth("t1", 1);
    },
  });
  assert.deepEqual(
    did.filter((one) => one !== "draft"),
    ["keys", "keys", "send"],
  );
});
test("a draft left there for ten minutes gives up with why, and nothing went", async () => {
  const { did, why, held } = await sending(["draft"]);
  assert.deepEqual([did.includes("send"), held], [false, false]);
  assert.match(why, /words of yours were waiting there/);
});
test("a session in no open tab, which takes no keys, still gets it once herdr-core lets go", async () => {
  host.refuse = () => true;
  try {
    const { did, why } = await sending([...Array(20).fill("empty"), "draft", "empty"], { stuck: true });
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

const NAV = { address: "t1", status: "idle" };
const both = async ({ since = 1, reply = ok, status = "idle", during = () => {} } = {}) => {
  const pressed = [];
  host.state.terminals = [{ ...NAV, status }];
  host.state.hc = async (args) => {
    pressed.push(args.slice(2));
    during();
    return reply;
  };
  await sendBoth("t1", since);
  return pressed.flat();
};
test("Send both now ends the draft on an empty line of its own, so what was held goes in right after it", async () => {
  host.reset({});
  // The last key has to be one herdr-core takes for a cleared box, with only a space before it on its line.
  assert.deepEqual(await both(), ["end", "ctrl+end", "ctrl+j", "ctrl+j", "space", "ctrl+u"]);
  assert.equal(bothFailed("t1", 1), null);
  assert.deepEqual(await both(), [], "a second press while the first is on its way types nothing more");
});
test("nothing that could answer a prompt is typed into a session with one, even one that comes up during the wait", async () => {
  host.reset({});
  assert.deepEqual(await both({ status: "blocked" }), []);
  assert.match(bothFailed("t1", 1), /waiting on a prompt/);
  const up = () => {
    host.state.terminals[0].status = "blocked";
  };
  assert.deepEqual(
    await both({ during: up }),
    ["end", "ctrl+end"],
    "and it can be pressed again after one that failed",
  );
  assert.match(bothFailed("t1", 1), /waiting on a prompt/);
});
test("Send both now types nothing into a shell its agent left behind", async () => {
  host.reset({});
  const quits = () => {
    host.state.terminals[0].program = SHELL;
  };
  assert.deepEqual(await both({ during: quits }), ["end", "ctrl+end"]);
  assert.match(bothFailed("t1", 1), /no agent is running there/);
});
test("a press that failed is told of the answer it was for, and not of one sent since", async () => {
  host.reset({});
  await both({ reply: { code: 1, stdout: "", stderr: '{"error":{"message":"t1 has finished"}}' } });
  assert.equal(bothFailed("t1", 1), "Couldn't send both: t1 has finished.");
  assert.equal(bothFailed("t1", Date.now() + 1), null);
});

test("what a key would send never reaches a terminal with the words", () => {
  assert.equal(keyless("one\r\ntwo\n\tthree é 🙂"), "one\ntwo\n\tthree é 🙂");
  const esc = String.fromCharCode(27);
  assert.equal(keyless(`a${esc}[201~\rrm -rf x\u0003b\u009b`), "a [201~\nrm -rf x b ");
});
