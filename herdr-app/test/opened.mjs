// The search as it opens over made-up docs and requests (searches.mjs), for its tests: the docs are files that tc-docs' own store read.

import { mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { focus_handle, host, loadMod } from "./fake-host.mjs";
import { tempFolder } from "./temp-folder.mjs";
import { DOCS, REQUESTS } from "./searches.mjs";
import { DOC_WORDS } from "../shared/docs-page.js";

const HOUR = 3_600_000,
  settle = () => new Promise((resolve) => setImmediate(resolve));
const dayName = (at) => new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

// `docs` and `requests` as searches.mjs has them, and `state` what else the window has.
export async function opened(t, { docs = DOCS, requests = REQUESTS, state = {} } = {}) {
  const home = tempFolder("tc-search-found-").replaceAll("\\", "/"),
    now = Date.now(),
    files = new Map(),
    days = new Map();
  t.after(() => {
    globalThis.tcTold?.by.delete(DOC_WORDS);
    rmSync(home, { recursive: true, force: true });
  });
  const save = ({ path, text, ago }) => {
    const file = `${home}/docs/${path}`,
      at = new Date(now - ago * HOUR);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    utimesSync(file, at, at);
    files.set(file, Math.round(at.getTime()));
  };
  docs.forEach(save);
  for (const { number, ago, title, said, more, stands = "live" } of requests) {
    const at = new Date(now - ago),
      time = at.toISOString(),
      line = JSON.stringify({ id: `ask-${number}`, at: time, asked: time, ask: stands, title, said, more });
    days.set(dayName(at), [...(days.get(dayName(at)) ?? []), line]);
  }
  mkdirSync(join(home, ".local/state/activity"), { recursive: true });
  for (const [day, lines] of days)
    writeFileSync(join(home, ".local/state/activity", `${day}.jsonl`), `${lines.join("\n")}\n`);
  host.reset({
    home,
    appHome: tempFolder("tc-search-app-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return null;
      }
    },
    exec: async () => ({
      code: 0,
      stdout: [...files].map(([file, at]) => `${at} ${statSync(file).size} ${file}`).join("\n"),
      stderr: "",
    }),
    ...state,
  });
  const store = await loadMod("tc-docs/store.js"),
    read = async () => {
      await store.readyWords(await store.loadDocs(settle), settle);
    };
  await read();
  const { default: Search } = await loadMod("tc-search/main.js"),
    search = new Search(),
    work = [],
    ticks = [];
  const cx = {
    focus_handle,
    notify() {},
    stop_propagation() {},
    spawn: (fn) => work.push(fn(cx)),
    sleep: async () => {},
    timer: { after() {}, every: (_ms, fn) => void ticks.push(() => fn(cx)) },
  };
  search.init(null, cx);
  await Promise.all(work);
  return {
    search,
    cx,
    read,
    save,
    tick: () => ticks.forEach((fn) => fn()),
    draw: () => search.render(cx),
    type: (words) => {
      search.input.set_value(words);
      search.input.listeners.change({}, cx);
    },
    // What's listed under a heading, as its titles.
    titles: (group) =>
      search
        .groups({})
        .filter(({ name }) => name === group)
        .flatMap(({ items }) => items.filter(({ kind }) => kind !== "more").map(({ title }) => title)),
  };
}
