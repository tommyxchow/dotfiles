// Home or Agents as Docs draws it, with nothing real behind it. The clock stands still, so how long a computer takes over
// a test never counts as time gone by.
import { host, find, loadMod, nested } from "./fake-host.mjs";
import { RAW } from "./fake-modules/gpui-kit.mjs";
import { patience } from "./patience.mjs";
const { NEEDS } = await import("../shared/home-data.js"),
  { APART_MS } = await import("../shared/lists.js");

export const TERMINAL = { pane: "p1", tab: "t1", terminal: "k1" },
  PAGE = { pane: "p2", tab: "t1", mod: "tc-docs" };
const real = Date.now;
let began = real();

// Runs `fn` as if `ms` had gone by since the page was made.
export function later(ms, fn) {
  const before = Date.now,
    at = began + ms,
    back = () => {
      Date.now = before;
    };
  Date.now = () => at;
  let ran;
  try {
    ran = fn();
  } catch (error) {
    back();
    throw error;
  }
  if (typeof ran?.then === "function") return ran.finally(back);
  back();
  return ran;
}

// Has a sidebar at work tell the pages what needs you, as a test puts it in shared state. With `false` it hasn't looked yet.
export function sidebarTells(tells = true) {
  const { by } = (globalThis.tcTold ??= { news: 0, by: new Map() });
  by.delete(NEEDS);
  by.get = (key) =>
    Map.prototype.get.call(by, key) ?? (key === NEEDS && tells ? host.state.shared?.[NEEDS] : undefined);
}

// The code of a page, by the name a test gave it.
const codes = new Map();
function codeOf(name) {
  if (!name) return loadMod("tc-docs/main.js");
  if (!codes.has(name)) codes.set(name, loadMod("tc-docs/main.js"));
  return codes.get(name);
}

// `state` is the window's: its panes, sessions and what the sidebar shared. `now` is for a test whose words depend on the day.
// What needs you counts as told by a sidebar at work, unless Herdr has `justBegan`. Each page loads its code anew, about 3 MB that Node never lets
// go, so a test that makes dozens of them gives them one `code` name, for which it's loaded once.
export async function homePage({
  page = "home",
  width = 1490,
  height = 1000,
  now,
  justBegan = false,
  code = null,
  ...state
} = {}) {
  const at = (began = now ?? Math.max(real(), began)),
    every = [],
    opened = [],
    counts = { drew: 0 };
  Date.now = () => at;
  globalThis.tcTold?.by.delete("tc.asks.settled"); // What another test pressed.
  host.reset({
    focused: { tab: "t1", pane: "p1" },
    panes: [TERMINAL, PAGE],
    spaces: [{ id: "s1", active: true, folder: "/code", tabs: [{ id: "t1" }] }],
    ...state,
  });
  localStorage.setItem("active", page);
  sidebarTells(!justBegan);
  const cx = {
    bind_keys() {},
    new: (View, props) => nested(View, props, cx),
    timer: { every: (ms, fn) => every.push([ms, fn]), after() {} },
    notify() {
      counts.drew++;
    },
    stop_propagation() {},
    open_url: (url) => opened.push(url),
    focus_handle: () => ({ focus() {} }),
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    sleep: () => new Promise(() => {}),
    spawn: (fn) => {
      fn(cx);
    },
  };
  const { default: Docs } = await codeOf(code),
    docs = new Docs();
  docs.init(null, cx);
  Object.assign(docs, { width, height });
  docs.isIn(host.state.panes.find(({ mod }) => mod === "tc-docs").pane);
  const settle = async () => {
      for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
    },
    // Each part is a view of its own, told of what it shows after the page's draw, a few at a time (`redraw` in row-views.js), and drawn then.
    draw = () => {
      const el = docs.render(cx),
        { timer } = cx,
        steps = [];
      cx.timer = {
        ...timer,
        after: (ms, then, how) => (ms && ms % APART_MS === 0 ? steps.push(then) : timer.after(ms, then, how)),
      };
      // A part can have rows with a view of their own in turn.
      const settle = (views) => {
        views.settle(cx);
        for (const then of steps.splice(0)) then(cx);
        for (const id of views.draws.keys()) {
          const own = views.views.get(id);
          void own?.entity[RAW].children;
          if (own?.motion.rows) settle(own.motion.rows);
        }
      };
      settle(docs.home.views);
      cx.timer = timer;
      return el;
    };
  // Its land has come up long ago, too, unless Herdr has only begun.
  if (docs.home) docs.home.firstLand.done = !justBegan;
  await settle();
  // It has read the log, which there's nothing in. That's from the disk, so on a busy computer it could come later and empty a page
  // that a test had just filled.
  for (const waits = patience(); !docs.activity.log.ready && waits();) await settle();
  // A press in a part runs as if on the page, which Herdr does a moment later, and a test would have to wait for each.
  docs.home.onPage = (press) => press(cx);
  host.ran = [];
  return {
    docs,
    it: docs.home,
    cx,
    opened,
    settle,
    draw,
    drew: () => counts.drew,
    at: (id) => find(draw(), id),
    click: (id) => find(draw(), id).handlers.on_click({}, cx),
    show: (id) => docs.showPage(id, cx),
    soon: () => every.filter(([ms]) => ms < 1000).forEach(([, fn]) => fn(cx)),
    tick: () => every.filter(([ms]) => ms === 1000).forEach(([, fn]) => fn(cx)),
  };
}
