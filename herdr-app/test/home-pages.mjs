// Home or Agents as Docs draws it, with nothing real behind it. The clock stands still, so how long a computer takes over
// a test never counts as time gone by.
import { host, find, loadMod, nested } from "./fake-host.mjs";
import { RAW } from "./fake-modules/gpui-kit.mjs";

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

// `state` is the window's: its panes, sessions and what the sidebar shared. `now` is for a test whose words depend on the day.
export async function homePage({ page = "home", width = 1490, height = 1000, now, ...state } = {}) {
  const at = (began = now ?? Math.max(real(), began)),
    every = [],
    opened = [],
    counts = { drew: 0 };
  Date.now = () => at;
  host.reset({
    focused: { tab: "t1", pane: "p1" },
    panes: [TERMINAL, PAGE],
    spaces: [{ id: "s1", active: true, folder: "/code", tabs: [{ id: "t1" }] }],
    ...state,
  });
  localStorage.setItem("active", page);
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
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    docs = new Docs();
  docs.init(null, cx);
  Object.assign(docs, { width, height });
  docs.isIn(host.state.panes.find(({ mod }) => mod === "tc-docs").pane);
  const settle = async () => {
      for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
    },
    // Each part is a view of its own, told of what it shows right after the page's draw, and drawn then.
    draw = () => {
      const el = docs.render(cx),
        { views } = docs.home;
      views.settle(cx);
      for (const id of views.draws.keys()) void views.views.get(id)?.entity[RAW].children;
      return el;
    };
  await settle();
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
