import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const {
  closing,
  closeTab,
  closePane,
  closeSession,
  closeSpace,
  closeHere,
  removeWorktree,
  LOOK,
  tabAsks,
  paneAsks,
  sessionAsks,
} = await loadMod("../shared/close-tab.js");
const { lookFirst } = await loadMod("../shared/close-check.js");
const claude = { name: "Claude Code", agent: true };
// Each space is { id: { tab: "k0 k1" } }, the terminals in each of its tabs. The first one of the first space is in front, and `at` are the agents at work.
const setUp = (spaces, at = "") => {
  const tabs = Object.entries(spaces).flatMap(([space, tabs]) =>
    Object.entries(tabs).map(([id, own]) => ({ id, space, own: own.split(" ").filter(Boolean) })),
  );
  const all = tabs
    .flatMap(({ own }) => own)
    .map((address) => ({
      address,
      name: address,
      program: claude,
      status: at.includes(address) ? "working" : "done",
      report: at.includes(address) ? { msg: `Busy in ${address}` } : null,
    }));
  host.reset({
    boxes: () => "empty",
    agents: all,
    terminals: all,
    spaces: Object.keys(spaces).map((id, i) => ({
      id,
      name: id,
      active: !i,
      tabs: tabs.filter((tab) => tab.space === id).map((tab, j) => ({ id: tab.id, active: !j })),
    })),
    panes: tabs.flatMap(({ id, own }) =>
      own.map((address) => ({
        pane: `p-${address}`,
        tab: id,
        terminal: address,
        program: claude,
        focused: address === "k0",
      })),
    ),
  });
};
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};
// tc-tabs hears of a look and does it, as here.
const HEARD = `tc-tabs.${LOOK}`;
// What it did, after any look: the question it asked, by what that's about, or the command it ran.
const did = async (close, meanwhile = () => {}) => {
  host.ran = [];
  close();
  for (const [what] of host.ran.filter(([what]) => what.startsWith(HEARD)))
    lookFirst(what.slice(HEARD.length), { after: () => ({ cancel() {} }) });
  meanwhile();
  await settle();
  return host.ran
    .filter(([what]) => !what.startsWith(HEARD))
    .map(([what, { props: { found, ...props } = {}, ...args } = {}]) =>
      what === "openOverlay" ? props : [what, args],
    );
};
const two = { shop: { t1: "k0", t2: "k1 k2" } };

test("a tab or a pane with an agent at work asks first, and any other closes at once", async () => {
  setUp(two, "k0 k1");
  assert.deepEqual(await did(() => closeTab("t1")), [{ close: "tab", id: "t1" }]);
  assert.deepEqual(await did(() => closePane("p-k1")), [{ close: "pane", id: "p-k1" }]);
  assert.deepEqual(
    await did(() => closePane("p-k0")),
    [{ close: "tab", id: "t1" }],
    "alone in its tab, it takes the tab with it",
  );
  assert.deepEqual(await did(() => closePane("p-k2")), [["pane.close", { pane: "p-k2" }]]);
  setUp(two);
  assert.deepEqual(await did(() => closeTab("t2")), [["tab.close", { id: "t2" }]]);
  assert.deepEqual(await did(() => closePane("p-k0")), [["pane.close", { pane: "p-k0" }]]);
});

test("one whose agent waits on your answer asks too, however it's closed", async () => {
  const waits = (address) => {
    setUp(two);
    for (const k of host.state.terminals)
      if (k.address === address) Object.assign(k, { status: "blocked", report: { msg: "approve Bash: git push" } });
  };
  waits("k0");
  for (const close of [
    () => closeTab("t1"),
    () => closePane("p-k0"),
    () => closeHere("tab.close"),
    () => closeHere("pane.close"),
  ])
    assert.deepEqual(await did(close), [{ close: "tab", id: "t1" }]);
  const { says, action, agents } = closing("tab", "t1");
  assert.deepEqual(
    [says, action, agents.map((one) => one.says)],
    ["Its agent needs you, and this ends it.", "Close tab", ["Approve Bash: git push"]],
  );
  setUp(two);
  Object.assign(
    host.state.terminals.find((k) => k.address === "k0"),
    {
      status: "error",
      report: { state: "error", msg: "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)" },
    },
  );
  const limited = closing("tab", "t1");
  assert.deepEqual(
    [limited.says, limited.agents.map((one) => one.says)],
    ["Its agent is at its usage limit, and this ends it.", ["Limit resets 7pm"]],
    "it stopped partway, so it still asks",
  );
  waits("k1");
  assert.deepEqual(await did(() => closePane("p-k1")), [{ close: "pane", id: "p-k1" }]);
  assert.deepEqual(
    await did(() => closePane("p-k2")),
    [["pane.close", { pane: "p-k2" }]],
    "the one beside it has nothing to lose",
  );
});

test("one whose turn ended on a question for you asks too, and a × that has already said so doesn't ask twice", async () => {
  setUp(two);
  host.state.shared = { "tc.yours": { k0: { says: "Should I merge it?" }, k1: { says: "Try it on your phone" } } };
  for (const close of [() => closeTab("t1"), () => closePane("p-k0"), () => closeHere("tab.close")])
    assert.deepEqual(await did(close), [{ close: "tab", id: "t1" }]);
  assert.deepEqual(await did(() => closeSession("k1")), [{ close: "pane", id: "p-k1" }]);
  const { says, agents } = closing("tab", "t1");
  assert.deepEqual(
    [says, agents.map((one) => [one.state, one.says])],
    ["Its agent needs you, and this ends it.", [["blocked", "Should I merge it?"]]],
  );
  assert.deepEqual([tabAsks("t1"), paneAsks("p-k1"), sessionAsks("k1")], [null, null, null], "a × says it in place");
  assert.deepEqual(await did(() => closeTab("t1", true)), [["tab.close", { id: "t1" }]]);
  assert.deepEqual(await did(() => closeSession("k1", true)), [["pane.close", { pane: "p-k1" }]]);
  host.state.terminals.find((k) => k.address === "k0").status = "working";
  assert.deepEqual(
    await did(() => closeTab("t1", true)),
    [{ close: "tab", id: "t1" }],
    "at work again by the second press, it still asks",
  );
});

test("whatever closes a whole space asks in our own box, or Herdr would in its own", async () => {
  setUp({ shop: { t1: "k0" }, solo: { t2: "k1 k2" } });
  assert.deepEqual(await did(() => closeSpace("shop")), [{ close: "space", id: "shop" }]);
  assert.deepEqual(await did(() => closeTab("t1")), [{ close: "tab", id: "t1" }]);
  assert.deepEqual(await did(() => closePane("p-k0")), [{ close: "tab", id: "t1" }]);
  assert.deepEqual(
    await did(() => closePane("p-k1")),
    [["pane.close", { pane: "p-k1" }]],
    "with another beside it, the tab stays",
  );
  assert.match(closing("tab", "t1").says, /last tab in shop, so the space closes too/);
  // Confirmed, or Herdr asks again.
  assert.deepEqual(
    [closing("space", "shop").command, closing("tab", "t1").command],
    [
      { name: "space.close", args: { id: "shop", confirmed: true } },
      { name: "tab.close", args: { id: "t1", confirmed: true } },
    ],
  );
});

test("removing a worktree names the agents it would end before Herdr's own box, and goes straight there with none", async () => {
  const herdrs = { space: "shop", action: "remove" };
  setUp(two, "k1");
  assert.deepEqual(await did(() => removeWorktree("shop")), [{ close: "worktree", id: "shop" }]);
  const { title, says, action, agents, command } = closing("worktree", "shop");
  assert.deepEqual(
    [title, says, action, agents.map(({ name }) => name), command.overlay.props],
    [
      "Remove worktree “shop”?",
      "This ends 3 terminals, and one agent is still working.",
      "Remove worktree…",
      ["k1"],
      herdrs,
    ],
  );
  setUp(two);
  assert.deepEqual(await did(() => removeWorktree("shop")), [herdrs]);
  assert.equal(closing("worktree", "gone"), null);
});

test("it knows who it would end and what each is doing, and that something has closed meanwhile", async () => {
  setUp(two, "k1");
  assert.deepEqual(closing("space", "shop").agents, [
    { pane: "p-k1", name: "k1", app: claude, state: "working", says: "Busy in k1" },
  ]);
  for (const [what, id] of [
    ["space", "gone"],
    ["tab", "gone"],
    ["pane", "gone"],
  ])
    assert.equal(closing(what, id), null);
});

test("a tab, a half or a space with Docs in it stays until Docs has sent, and any other closes", async () => {
  const said = [],
    sending = (sendId) => {
      setUp({ shop: { t1: "k0", t2: "k1" }, api: { t3: "k2 k3" } });
      host.state.panes[1].mod = "tc-docs";
      host.state.shared = { "tc.docs.answers": { "~/docs/a.md": { sending: Date.now(), sendId } } };
      host.state.notify = ({ title }) => said.push(title);
    };
  sending("page-1");
  for (const close of [() => closeTab("t2"), () => closePane("p-k1"), () => closeSpace("shop")])
    assert.deepEqual([await did(close), said.splice(0)], [[], ["Docs is still sending"]]);
  assert.deepEqual([await did(() => closeTab("t1")), said], [[["tab.close", { id: "t1" }]], []], "with no Docs in it");
  sending("side-1");
  assert.deepEqual(
    [await did(() => closeTab("t2")), said],
    [[["tab.close", { id: "t2" }]], []],
    "the sidebar's own send goes on without it",
  );
});

test("a tab, a half or a space with Changes in it stays until your comments have gone", async () => {
  const said = [],
    sending = (at) => {
      setUp({ shop: { t1: "k0", t2: "k1" }, api: { t3: "k2 k3" } });
      host.state.panes[1].mod = "tc-changes";
      host.state.shared = { "tc.changes.sending": { "/shop": at } };
      host.state.notify = ({ title }) => said.push(title);
    };
  sending(Date.now());
  for (const close of [() => closeTab("t2"), () => closePane("p-k1"), () => closeSpace("shop")])
    assert.deepEqual([await did(close), said.splice(0)], [[], ["Changes is still sending"]]);
  assert.deepEqual(
    [await did(() => closeTab("t1")), said],
    [[["tab.close", { id: "t1" }]], []],
    "with no Changes in it",
  );
  sending(Date.now() - 61000);
  assert.deepEqual(
    [await did(() => closeTab("t2")), said],
    [[["tab.close", { id: "t2" }]], []],
    "a send that never came back holds it a minute at most",
  );
});

test("with nothing named, it closes what's in front of you", async () => {
  setUp({ shop: { t1: "k0 k1", t2: "k2" } });
  assert.deepEqual(await did(() => closeHere("tab.close")), [["tab.close", { id: "t1" }]]);
  assert.deepEqual(await did(() => closeHere("pane.close")), [["pane.close", { pane: "p-k0" }]]);
  assert.deepEqual(await did(() => closeHere("space.close")), [{ close: "space", id: "shop" }]);
});

test("asked again before it's answered, it's one question and not two", async () => {
  setUp(two, "k0");
  host.ran = [];
  closeHere("tab.close");
  const first = `overlay-${host.ran.length}`;
  closeHere("tab.close");
  assert.equal(host.state.closed, first);
});

// A space of shells, with what Herdr's core and the computer say of each: `at` changes one terminal, by its address.
const shell = { name: "PowerShell", shell: true };
const PROMPT = "PS C:\\shop>";
const setShells = (spaces, at = {}) => {
  setUp(spaces);
  const pids = Object.fromEntries(host.state.terminals.map(({ address }, i) => [address, 100 + i])),
    of = (address) => ({ last: PROMPT, ...at[address] });
  for (const one of host.state.panes) one.program = at[one.terminal]?.program ?? shell;
  for (const k of host.state.terminals)
    Object.assign(k, { status: at[k.address]?.status ?? null, program: at[k.address]?.program ?? shell });
  host.state.agents = host.state.terminals.filter((k) => k.status);
  const core = ({ [0]: what, [1]: address }) =>
    what === "read"
      ? { text: `hello\n${of(address).last}`, complete: true }
      : {
          state: "live",
          status: null,
          pid: pids[address],
          foreground: { pid: pids[address], name: "pwsh.exe", argv: ["pwsh.exe"] },
        };
  host.state.hc = async (args) => ({ code: 0, stdout: JSON.stringify(core(args)) });
  host.state.exec = async () => {
    host.looks = (host.looks ?? 0) + 1;
    return {
      code: 0,
      stdout: Object.entries(pids)
        .map(([address, pid]) => {
          const { beside = "", silent } = of(address);
          return `on ${pid} ${pid}${beside}\n${silent ? "" : `runs ${pid} 1\n`}${pid} 1 -`;
        })
        .join("\n"),
    };
  };
};
const GONE = [["space.close", { id: "shop", confirmed: true }]],
  ASKED = [{ close: "space", id: "shop" }];

test("a space with only idle shells closes at once, by every way to close it", async () => {
  setShells(two);
  assert.deepEqual(await did(() => closeSpace("shop")), GONE);
  assert.deepEqual(await did(() => closeHere("space.close")), GONE);
  setShells({ shop: { t1: "k0" } });
  const LAST = [["tab.close", { id: "t1", confirmed: true }]];
  for (const close of [
    () => closeTab("t1"),
    () => closePane("p-k0"),
    () => closeHere("tab.close"),
    () => closeHere("pane.close"),
  ])
    assert.deepEqual(await did(close), LAST, "its last tab or pane takes it along");
  setShells({ shop: { t1: "" } });
  assert.deepEqual(await did(() => closeSpace("shop")), GONE, "nothing in it at all");
  setShells(two);
  Object.assign(host.state.panes[1], { terminal: null, mod: "tc-changes", program: null });
  assert.deepEqual(await did(() => closeSpace("shop")), GONE, "one of our pages has nothing to lose");
});

test("it asks for anything but an idle shell, and for whatever can't be told", async () => {
  const asks = async (at, change = () => {}, why = "") => {
    setShells(two, at);
    change();
    assert.deepEqual(await did(() => closeSpace("shop")), ASKED, why);
  };
  await asks({ k1: { program: claude } }, undefined, "an agent at rest");
  await asks({ k1: { program: { name: "Vite" } } }, undefined, "a server");
  await asks({ k2: { beside: " 900" } }, undefined, "a job in the background of a shell");
  await asks({ k2: { silent: true } }, undefined, "only two of the three PowerShells answered");
  await asks({ k0: { last: `${PROMPT} while(1){Start-Sleep 1}` } }, undefined, "a loop inside the shell");
  await asks(
    {},
    () => {
      host.state.exec = async () => {
        throw new Error("timed out");
      };
    },
    "no answer",
  );
  await asks(
    {},
    () => {
      host.state.hc = async () => ({ code: 1, stdout: "" });
    },
    "no core",
  );
  await asks(
    {},
    () => {
      host.state.spaces[0].machine = "vps";
    },
    "another computer",
  );
  await asks(
    {},
    () => {
      Object.assign(host.state.panes[1], { terminal: null, program: null, mod: "browser" });
    },
    "a page we don't know",
  );
  await asks(
    {},
    () => {
      host.state.terminals.push({ address: "k9", parent: "k1", state: "live" });
    },
    "a helper one of them started",
  );
  await asks(
    {},
    () => {
      host.state.terminals.push({ address: "k9", state: "live", labels: { "herdr.space": "shop" } });
    },
    "one kept out of sight",
  );
});

test("what changes during the look is asked about, and a second press then is the same question", async () => {
  setShells(two);
  assert.deepEqual(
    await did(
      () => closeSpace("shop"),
      () => {
        host.state.terminals[1].status = "working";
        host.state.panes[1].program = claude;
      },
    ),
    ASKED,
  );
  setShells(two);
  assert.deepEqual(
    await did(
      () => closeSpace("shop"),
      () => host.state.panes.push({ pane: "p-new", tab: "t1", terminal: "k7", program: shell }),
    ),
    ASKED,
  );
  setShells(two);
  host.looks = 0;
  assert.deepEqual(
    [
      await did(() => {
        closeSpace("shop");
        closeSpace("shop");
      }),
      host.looks,
    ],
    [GONE, 1],
  );
  setShells(two);
  assert.deepEqual(
    await did(
      () => closeSpace("shop"),
      () => {
        host.state.spaces = [];
      },
    ),
    [],
    "it closed by itself",
  );
});

test("the look is tc-tabs' to do, since a menu that asked for it has closed, and without tc-tabs it asks", async () => {
  setShells(two);
  host.ran = [];
  closeSpace("shop");
  await settle();
  assert.deepEqual(host.ran, [["tc-tabs.look=space shop", undefined]]);
  host.refuse = (command) => command.startsWith("tc-tabs.");
  host.ran = [];
  try {
    closeSpace("shop");
    assert.deepEqual(
      host.ran.map(([, spec]) => spec.props),
      ASKED,
    );
  } finally {
    host.refuse = null;
  }
});

test("a program that still runs is asked about like a session, and a worktree of shells still goes to Herdr's box", async () => {
  setShells(two, { k1: { program: { name: "Vite" } } });
  assert.deepEqual(await did(() => closeTab("t2")), [{ close: "tab", id: "t2" }]);
  assert.deepEqual(await did(() => closePane("p-k2")), [["pane.close", { pane: "p-k2" }]], "the shell beside it");
  setShells(two);
  assert.deepEqual(await did(() => removeWorktree("shop")), [{ space: "shop", action: "remove" }]);
});

test("a session with a pane closes as its pane does, and one without says what ends", async () => {
  setUp({ shop: { t1: "k0" }, app: { t2: "k1 k2" } }, "k1");
  const bare = (address, status, more) => ({ address, name: address, status, program: claude, ...more });
  host.state.terminals = [
    ...host.state.terminals,
    bare("k3", "blocked", { parent: "k0" }),
    bare("k4", "done"),
    bare("k5", "idle"),
    bare("k6", "working", { parent: "k5" }),
    bare("k7", "idle", { state: "exited", parent: "k4" }),
  ];
  assert.deepEqual(
    await did(() => closeSession("k0")),
    await did(() => closePane("p-k0")),
    "also where that takes the space, and with a worker under it",
  );
  assert.deepEqual(await did(() => closeSession("k2")), [["pane.close", { pane: "p-k2" }]]);
  assert.deepEqual(
    await did(() => closeSession("k4")),
    [["terminal.kill", { terminal: "k4" }]],
    "at rest, and what it started has ended",
  );
  assert.deepEqual(await did(() => closeSession("k3")), [{ close: "session", id: "k3" }]);
  assert.equal(closing("session", "k3").says, "It needs you, and this ends it.");
  assert.deepEqual(await did(() => closeSession("k5")), [{ close: "session", id: "k5" }]);
  assert.equal(closing("session", "k5").says, "This ends it. Anything it started may end too.");
  assert.deepEqual(await did(() => closeSession("k7")), [], "it ended already");
});

test("HQ stays open whatever a × or a key does, and its tab's menu asks before it ends", async () => {
  const program = claude,
    said = [],
    setHq = (spaces, at, more = {}) => {
      setUp(spaces, at);
      Object.assign(
        host.state.terminals.find(({ address }) => address === "k0"),
        { name: "hq", program, state: "live", labels: { "tc.agent": "hq" }, ...more },
      );
      host.state.notify = ({ title, body }) => said.push(`${title}. ${body}`);
    };
  const KEPT = "HQ stays open. Right-click its tab to close it.";
  for (const at of ["", "k0"])
    for (const [spaces, own] of [
      [two, {}],
      [{ shop: { t1: "k0 k1", t2: "k2" } }, {}],
      [{ shop: { t1: "k0" }, api: { t2: "k1" } }, {}],
    ])
      for (const close of [
        () => closeTab("t1"),
        () => closeTab("t1", true),
        () => closePane("p-k0"),
        () => closeSession("k0", true),
        () => closeHere("tab.close"),
        () => closeHere("pane.close"),
        () => closeHere("space.close"),
      ]) {
        setHq(spaces, at, own);
        assert.deepEqual([await did(close), said.splice(0)], [[], [KEPT]], `${JSON.stringify(spaces)} ${close}`);
      }

  // With the keyboard in a window over it no pane is in front, and Herdr's own command would still close the one under it.
  setHq(two, "k0");
  for (const pane of host.state.panes) pane.focused = false;
  assert.deepEqual([await did(() => closeHere("pane.close")), said.splice(0)], [[], [KEPT]]);

  setHq(two, "");
  assert.deepEqual(await did(() => closeTab("t1", false, true)), [{ close: "tab", id: "t1" }]);
  const { title, says, action, hq } = closing("tab", "t1");
  assert.deepEqual(
    [title, says, action, hq],
    ["Close HQ?", "This ends HQ, and anything it started may end too.", "Close HQ", true],
  );
  assert.deepEqual(
    await did(() => removeWorktree("shop")),
    [{ close: "worktree", id: "shop" }],
    "nor does its worktree go without a word",
  );
  setHq({ shop: { t1: "k0 k1", t2: "k2" } }, "");
  assert.equal(closing("tab", "t1").says, "This ends HQ and 1 other terminal, and anything it started may end too.");
  assert.deepEqual(
    await did(() => closePane("p-k1")),
    [["pane.close", { pane: "p-k1" }]],
    "what's beside it closes as ever",
  );

  // One that was replaced, one that ended, and a shell where it ran.
  for (const more of [
    { labels: { "tc.agent": "hq-retired" } },
    { state: "exited" },
    { program: { name: "bash", shell: true } },
  ]) {
    setHq(two, "", more);
    assert.deepEqual(
      [await did(() => closeTab("t1")), said],
      [[["tab.close", { id: "t1" }]], []],
      JSON.stringify(more),
    );
  }
});

test("a worker that opened itself beside HQ goes back when its pane is closed, and isn't ended", async () => {
  setUp(two, "k2");
  host.state.panes.find((one) => one.terminal === "k2").pane = "side:k2:1";
  assert.deepEqual(await did(() => closePane("side:k2:1")), [["terminal.park", { terminal: "k2" }]]);
  assert.deepEqual(await did(() => closeSession("k2")), [{ close: "session", id: "k2" }]);
});
