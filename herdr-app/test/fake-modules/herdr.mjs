// Fake "herdr": host functions that read from `host.state`, which a test sets
// with host.reset({...}). Commands a mod runs land in `host.ran`.

const STILL = {
  catchingUp: () => false,
  fold() {},
  folded: (_id, open, rows) => (open ? rows() : []),
  spread: (_id, open, rows) => (open ? rows() : []),
};
// Two a mod mixes with others, so they need numbers in them, or every mix would come out the same.
const MIXED = { unread: "#4385be", match: "#d0a215" };
const THEME = new Proxy(
  {},
  {
    // Each color is its own name after a "#", like "#dim", so a test can tell them apart
    // and a mod's `+ "26"` alpha suffix still makes a string.
    // A panel's look isn't a color: a theme has one only once a panel has dressed it. Its motion is one where nothing moves.
    get: (_t, name) =>
      name === "motion" ? STILL : typeof name === "string" && name !== "look" ? (MIXED[name] ?? `#${name}`) : undefined,
  },
);

function defaults() {
  return {
    agents: [],
    terminals: [],
    spaces: [],
    panes: [],
    machines: [],
    focused: null,
    sidebarWidth: 268,
    shared: {},
    props: {},
    settings: { font_size: 14, font_family: "Nordwand Mono" },
    window: { platform: "windows", visible: true, active: true, fullscreen: false },
    keys: [],
    exec: async () => ({ code: 1, stdout: "", stderr: "not in tests" }),
    hc: async () => ({ code: 1, stdout: "", stderr: "" }),
    readTextFile: async () => null,
  };
}

// The promises of nextCommand still waiting for a command.
const heard = [];

const keeper = {
  get list() {
    return terminals();
  },
  get focus() {
    return focused();
  },
  at: Infinity,
};
export const host = {
  state: defaults(),
  ran: [],
  order: null,
  reset(state = {}) {
    // The pointer is on no row and no card, as in a window that just opened (shared/hover-card.js).
    if (globalThis.tcPointed) Object.assign(globalThis.tcPointed, { row: null, card: null });
    delete globalThis.tcComments;
    this.state = { ...defaults(), ...state };
    this.ran = [];
    this.order = null;
    this.slow = false;
    heard.length = 0;
    // In the app the row for Docs keeps the terminals for every panel (shared/lists.js), so here too somebody does, with what a test says
    // there is. A row that a test opens takes that over until the next one.
    globalThis.tcLists ??= { ears: new Set() };
    globalThis.tcLists.lender = keeper;
    globalThis.tcKept?.facts.clear(); // What tell.js hasn't put in shared state yet.
    globalThis.tcTold?.by.delete("tc.docs.open"); // Nor what a page was asked last (pages.js).
    globalThis[Symbol.for("tc.boxes")]?.clear(); // Nor a box the test before was typing in (one-box.js).
    for (const list of Object.values(globalThis[Symbol.for("tc.words.net")] ?? {})) list.length = 0; // Nor its words (word-net.js).
    globalThis.localStorage = storage(state.localStorage);
  },
};

// A mod's localStorage. Herdr gives each mod and props its own, so a test that runs two
// copies with different props (the side panel's and a tab's) swaps in a second one.
export function storage(entries = {}) {
  const store = new Map(Object.entries(entries));
  return {
    // undefined for a missing key, as the app gives, though its typings say null.
    getItem: (k) => store.get(k),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    flush: async () => {},
    store,
  };
}

host.reset();
export const agents = () => host.state.agents;
// New objects on every call, as Herdr gives: one is told from another by its address.
export const terminals = () =>
  host.state.terminals.map((k) => ({
    ...k,
    ...(k.labels && { labels: { ...k.labels } }),
    ...(k.report && typeof k.report === "object" && { report: { ...k.report } }),
  }));
// A chat with the keyboard is in a tab, so a test that says only which one it is needn't make up the rest. One that makes up all of it
// says `isWhole`, and nothing is added.
const FRONT = "front";
export const spaces = () => {
  const { spaces, isWhole } = host.state;
  if (isWhole || !spaces.some((one) => one.active && one.tabs?.length === 0)) return spaces;
  const { focused } = host.state;
  if (!focused?.terminal) return spaces;
  return spaces.map((one) =>
    one.active && one.tabs?.length === 0 ? { ...one, tabs: [{ id: focused.tab ?? FRONT, active: true }] } : one,
  );
};
// Herdr lists every pane in every tab, so an agent a test gives a pane is in one of them.
export const panes = () => {
  const { panes, agents } = host.state,
    more = agents.filter((a) => a.pane && !panes.some((p) => p.pane === a.pane));
  return inFocus(
    more.length
      ? [...panes, ...more.map(({ pane, address, tab = null }) => ({ pane, terminal: address, tab }))]
      : panes,
  );
};
// Its lists and `focused()` never disagree, so where a test's panes say nothing of it, the one that's focused is marked.
const inFocus = (panes) => {
  if (host.state.isWhole || panes.some((one) => "focused" in one)) return panes;
  const at = host.state.focused;
  if (!at) return panes;
  const isIt = (one) => (at.pane ? one.pane === at.pane : at.terminal && one.terminal === at.terminal);
  if (panes.some(isIt)) return panes.map((one) => (isIt(one) ? { ...one, focused: true } : one));
  if (spaces() === host.state.spaces) return panes;
  const { tab = FRONT, pane = FRONT, terminal, cwd = null } = at;
  return [...panes, { pane, tab, terminal, cwd, focused: true }];
};
export const machines = () => host.state.machines;
export const focused = () => host.state.focused;
// A test can give the whole tree as `layout`; otherwise only the sidebar, at sidebarWidth.
export const layout = () =>
  host.state.layout ?? { id: "root", children: [{ id: "sidebar", size: { px: host.state.sidebarWidth } }] };
export const layouts = () => host.state.layouts ?? [];
export const shared = (key) => host.state.shared[key];
// What's here is the value itself, which a test changes as it likes, so nobody keeps it (one-read.js). `copies: true` is as Herdr does it.
Object.defineProperty(shared, "isItself", { get: () => !host.state.copies });
export const setShared = (key, value) => {
  host.refuseShared?.(key); // Throws where a test has Herdr stop what runs too long.
  host.state.shared[key] = host.state.copies && value ? structuredClone(value) : value;
  host.afterShared?.(key); // The same with this much saved.
};
export const setAgentOrder = (order) => {
  host.order = order;
};
// `host.refuse` says which commands throw, as Herdr does for a computer it cannot reach.
export const run = (command, args) => {
  if (host.refuse?.(command, args)) throw new Error("refused");
  host.ran.push([command, args]);
};
export const openOverlay = (spec) => {
  host.ran.push(["openOverlay", spec]);
  return `overlay-${host.ran.length}`;
};
export const closeOverlay = (id) => {
  host.state.closed = id;
};
export const props = () => host.state.props;
export const theme = () => host.state.theme ?? THEME;
export const themes = () => host.state.themes ?? [];
export const settings = () => host.state.settings;
export const layoutOptions = () => host.state.layoutOptions ?? {};
export const window = () => host.state.window;
export const keys = () => host.state.keys;
export const updates = () => ({ app: {} });
export const checking = () => Boolean(host.state.checking);
export const appHome = () => host.state.appHome ?? "/fake/herdr-app";
export const home = () => host.state.home ?? "/fake/home";
// `hc` run that way is the same `hc`, but for the look at who's in a terminal (chatAt in shared/deliver.js): the program there and its chat, which a
// test says with `chats`, as { pid, id }, null where nothing can tell. Without it a terminal has the same one all along.
// `id` null is a program with no such file, and "?" one whose file can't be read. "never" is a look that never ends.
const chatIn = (address) => (host.state.chats ? host.state.chats(address) : { pid: 90001, id: "a" });
// A session has no box to look in (shared/deliver.js) unless a test says what's in it, with `boxes`, nor anything to say whether a
// message arrived, unless one does with `arrived`.
export const exec = (command, args, ...more) =>
  command === "hc" && args[0] === "get"
    ? new Promise((done) => {
        const { looks } = host.state;
        if (looks) return void looks(args[1]).then(done); // A test that says how long a look takes answers it too.
        const chat = chatIn(args[1]);
        if (chat !== "never")
          done({ code: 0, stdout: JSON.stringify({ state: "live", foreground: { pid: chat?.pid } }), stderr: "" });
      })
    : command === "hc"
      ? host.state.hc(args, ...more)
      : command === "node" && args[1] === "box"
        ? Promise.all(args.slice(2).map((address) => host.state.boxes?.(address) ?? "none")).then((said) => ({
            code: 0,
            stdout: said.join("\n"),
            stderr: "",
          }))
        : command === "node" && args[1] === "arrived"
          ? Promise.resolve({ code: 0, stdout: host.state.arrived?.(...args.slice(2)) ?? "unknown", stderr: "" })
          : host.state.exec(command, args, ...more);
export const hc = (...args) => host.state.hc(...args);
export const readTextFile = (path, ...more) => {
  const pid = /\/\.claude\/sessions\/(\d+)\.json$/.exec(path)?.[1],
    chat =
      pid &&
      [...host.state.terminals.map(({ address }) => address), ""].map(chatIn).find((one) => String(one?.pid) === pid);
  if (!chat) return host.state.readTextFile(path, ...more); // A test can have written that one itself.
  return Promise.resolve(chat.id === "?" ? '{"sess' : chat.id ? JSON.stringify({ sessionId: chat.id }) : null);
};
export const writeTextFile = async (...args) => host.state.writeTextFile?.(...args);
export const watchFolder = (dir) => {
  if (host.state.watchFolder) return host.state.watchFolder(dir);
  const p = new Promise(() => {});
  p.cancel = () => {};
  return p;
};
// Waits forever, as the app does until a command comes, so a loop over it can be started.
// Waits for host.command, which hands its words to whoever asked first.
export const nextCommand = () => new Promise((resolve) => heard.push(Object.assign(resolve, { copy: host.copy })));
host.command = (words) => heard.shift()?.(words);
// To every panel of one copy of the code, as Herdr does. Says how many heard it. Those of a copy before never hear anything again.
host.commandAll = (words, copy) => {
  const hear = heard.splice(0).filter((one) => one.copy === copy);
  for (const one of hear) one(words);
  return hear.length;
};
export const notify = (note) => host.state.notify?.(note);
export const commands = () => host.state.commands ?? [];
export const fonts = () =>
  host.state.fonts ?? ["Allo TT", "Allo TT Tabular", "Departure Mono", "Nordwand Mono", "JetBrains Mono"];
export const knownAgents = async () => host.state.knownAgents ?? [];
export const placement = () => null;
export const setWindowTitle = (title) => void (host.titles ??= []).push(title);
export const setBadge = () => {};
export const playSound = () => {
  host.sounds = (host.sounds ?? 0) + 1;
};
export const pickFolder = async () => null;
export const pickFiles = async () => [];
export const telemetry = () => {};
