// Docs with its page open on a made-up doc, for the tests of comments: what's written on it, and every message that went.

import { host, loadMod, nested, find } from "./fake-host.mjs";
import { tempFolder } from "./temp-folder.mjs";

export const settle = async (turns = 1) => {
  for (let i = 0; i < turns; i++) await new Promise((resolve) => setImmediate(resolve));
};
export const DIR = "/fake/home/.claude/plans",
  KEY = "~/.claude/plans/plan.md",
  OTHER = "~/.claude/plans/other.md";
export const PLAN =
  "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\nFirst part.\n\nSecond part.\n\n## Two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n![The page](page.png)\n";
export const ASKS =
  "# Plan\n\nVerdict: needs you: one question.\n\nWhy we ask.\n\n## 20. Which way?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The reader.** Nicest.\n";
export const session = (address, name, labels = {}) => ({
  address,
  name,
  state: "live",
  labels,
  report: { app: "claude-code" },
  program: { name: "Claude Code", agent: true },
  cwd: "/work",
  created_ms: 1,
});
export const HQ = session("t14", "hq", { "tc.agent": "hq" }),
  NAV = session("t22", "nav-flicker");

// The page open on the doc, which `from` asked about. `fails` are the first sends that don't go through.
export async function open({
  body = PLAN,
  from = { address: "t22", name: "nav-flicker" },
  fails = 0,
  shared = {},
  terminals = [HQ, NAV],
} = {}) {
  for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null;
  const files = { "plan.md": body, "other.md": "# Other\n\nVerdict: good, nothing for you.\n\nIts words.\n" },
    sent = [],
    copied = [];
  let saves = 0;
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    sleep: () => Promise.resolve(),
    write_to_clipboard: (words) => copied.push(words),
    focus_handle: () => ({ focus() {}, is_focused: () => true }),
    timer: { every() {}, after() {} },
    spawn: (fn) => void fn(cx),
  };
  host.reset({
    appHome: tempFolder("docs-batch-"),
    window: { platform: "macos", visible: true },
    terminals,
    exec: async (_program, args) => {
      if (String(args[0]).endsWith("close-up.mjs")) {
        const { pins } = JSON.parse(args[1]);
        return {
          code: 0,
          stdout: JSON.stringify(
            Object.fromEntries(pins.map(({ id }) => [id, { panel: "After", closeUp: "/fake/close-ups/a.png" }])),
          ),
          stderr: "",
        };
      }
      return {
        code: 0,
        stdout: Object.entries(files)
          .map(([name, b]) => `${Date.now() + saves++} ${b.length} ${DIR}/${name}`)
          .join("\n"),
        stderr: "",
      };
    },
    readTextFile: async (path) => files[path.slice(path.lastIndexOf("/") + 1)] ?? null,
    hc: async (args) => {
      if (fails-- > 0) return { code: 1, stdout: "", stderr: "it is busy" };
      sent.push(args);
      return { code: 0, stdout: "", stderr: "" };
    },
    shared: { "tc.docs.answers": { [KEY]: { from, said: {} } }, ...shared },
  });
  const { default: Docs } = await loadMod("tc-docs/main.js");
  const page = async () => {
    const docs = new Docs();
    docs.init(null, cx);
    docs.pieces.ahead = Infinity;
    await settle();
    docs.width = 1400;
    docs.show(KEY, cx);
    const at = (id) => find(docs.render(cx), id),
      has = (id) => at(id) ?? null,
      click = async (id) => {
        at(id).handlers.on_click({}, cx);
        await settle(6);
      },
      part = (words) => docs.doc().blocks.findIndex((b) => (b.text ?? "").includes(words)),
      type = (words) => {
        const { input } = docs.comments;
        input.set_value(words);
        input.listeners.change({}, cx);
      };
    const start = async (words, note) => {
      const i = part(words);
      at(`part-${KEY}|${i}`).handlers.on_hover(true, cx);
      await click(`comment-${i}`);
      type(note);
    };
    const write = async (words, note) => {
      await start(words, note);
      await click("comment-add");
    };
    // A pin on one pixel of the picture, whose file isn't there.
    const pin = (words, spot, note) => {
      docs.answers.copyOf = async () => ({ path: "docs-images/page.png" });
      docs.comments.pin(docs.doc(), part(words), spot);
      type(note);
      docs.comments.add(docs.doc());
    };
    // What goes on by itself: the half second's look at the page, a save of the doc, and another doc in its place for a while.
    const pass = async () => {
      for (let i = 0; i < 4; i++) docs.comments.tick(docs.doc());
      files["plan.md"] += "\nOne more line.\n";
      await docs.load(cx);
      docs.show(OTHER, cx);
      docs.render(cx);
      docs.show(KEY, cx);
      docs.render(cx);
      await settle(6);
    };
    return { docs, cx, at, has, click, part, type, start, write, pin, pass };
  };
  // The row over the pages, which hears what a session asks of Docs. A page hears it too, as every panel does in Herdr.
  const row = new Docs();
  host.state.props = { part: "sidebar" };
  row.init(null, cx);
  host.state.props = {};
  const shown = await page();
  const says = async (command) => {
    for (const _one of [row, shown]) host.command(`tc-docs.${command}`);
    await settle(3);
  };
  return { ...shown, row, page, files, sent, copied, says };
}
export const kept = () => host.state.shared["tc.docs.comments"]?.[KEY] ?? { list: [], drafts: [] };
// A message without how to reply to its comments and each one's id, which is never the same twice, for a test of the rest of it.
// replies.test.mjs is about those.
export const asWritten = (message) =>
  message.replace(/^(Comment \d+) \([^)\s]+\)/gm, "$1").replace(/\n\nAnswer here as always\. Then put [^]*$/, "");
