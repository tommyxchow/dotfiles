import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { find, host, loadMod, style, theme } from "../test/fake-host.mjs";

const { askButton, askLater, askNow, aboutSession, withAsk } = await loadMod("../shared/ask-hq.js"),
  { dress } = await loadMod("../shared/look.js");
const { Motion } = await import("./motion.js"),
  { div } = await import("gpui-kit");

const HQ = {
    address: "t2",
    name: "hq",
    labels: { "tc.agent": "hq" },
    program: { agent: "claude" },
    state: "live",
    report: {},
    status: "idle",
  },
  NAV = { address: "t7", name: "nav", labels: {}, state: "live", report: {}, status: "idle" };
function start({ terminals = [HQ, NAV], screen = null, clipboard = "mine", box = "empty" } = {}) {
  const clip = { text: clipboard, all: [] },
    keys = [],
    notes = [];
  host.reset({
    terminals,
    panes: terminals.map(({ address }) => ({ pane: `p-${address}`, terminal: address, tab: `tab-${address}` })),
    focused: { tab: "tab-other", terminal: null },
    notify: (note) => notes.push(note),
    hc: async () => ({ code: 0, stdout: screen ?? "", stderr: "" }),
    boxes: () => box,
  });
  const cx = {
    notify() {},
    stop_propagation() {},
    spawn: (fn) => (cx.job = fn(cx)),
    timer: { after() {} },
    sleep: async () => {
      const went = host.ran.findLast(([name]) => name === "pane.focus");
      if (went)
        host.state.focused = { tab: went[1].pane.replace("p-", "tab-"), terminal: went[1].pane.replace("p-", "") };
    },
    read_from_clipboard: () => clip.text,
    write_to_clipboard: (words) => {
      clip.text = words;
      clip.all.push(words);
    },
  };
  return { cx, clip, keys, notes, ran: () => host.ran.map(([name]) => name), t: dress(new Motion().on(theme(), cx)) };
}
const pair = (t, words = "the words") => withAsk(t, "x", div().id("copy-x"), words, { box: 24 });

test("Ask HQ types the words into HQ's box, unsent, with a new line after them, and the clipboard comes back", async () => {
  const { cx, clip, ran, t } = start();
  const button = find(pair(t), "to-hq-x");
  assert.equal(style(button, "accessibility_label"), "Ask HQ");
  button.handlers.on_click({}, cx);
  await cx.job;
  assert.deepEqual(ran(), ["pane.focus", "terminal.paste"]);
  assert.deepEqual(clip.all, ["the words\n\n", "mine"]);
});

test("words already in HQ's box stay, and the new ones start on a line under them", async () => {
  const rule = "─".repeat(40),
    { cx, clip, ran, t } = start({ screen: `hello\n${rule}\n❯ half a question\n${rule}\n  auto mode`, box: "draft" });
  find(pair(t), "to-hq-x").handlers.on_click({}, cx);
  await cx.job;
  assert.deepEqual(ran(), ["pane.focus", "terminal.send_key", "terminal.send_key", "terminal.paste"]);
  assert.equal(clip.all[0], "\nthe words\n\n");
});

test("a copied picture is kept in a file for the paste and put back after, and says where it is when that fails", async () => {
  for (const [code, says] of [
    [0, null],
    [4, null], // Something else was copied since.
    [1, /^It's in .*held-picture-\d+\.png$/],
  ]) {
    const { cx, clip, notes, t } = start({ clipboard: undefined }),
      did = [];
    clip.text = undefined; // As Herdr says it of a picture.
    host.state.exec = async (_command, args) => {
      const back = /SetDataObject/.test(args.join(" "));
      did.push(back ? "back" : "kept");
      return { code: back ? code : 0, stdout: "", stderr: "" };
    };
    find(pair(t), "to-hq-x").handlers.on_click({}, cx);
    await cx.job;
    assert.deepEqual(did, ["kept", "back"]);
    assert.deepEqual(clip.all, ["the words\n\n"]);
    assert.equal(notes.length, says ? 1 : 0);
    if (says) assert.match(notes[0].body, says);
  }
});

test("on a Mac the picture goes back only over its own words, told apart with an emoji across the cut too", async () => {
  const words = `${"x".repeat(199)}😀 and 😀${"y".repeat(199)}`;
  // What the script gets of the system there: `exit` comes only with stdlib, and an argument is text that has been through UTF-8.
  const mac = (script, args, board) => {
    const known = new Set(),
      $ = {
        NSBitmapImageRep: {
          imageRepWithContentsOfFile: () => ({ isNil: () => false, representationUsingTypeProperties: () => "png" }),
        },
        NSDictionary: {},
        NSPasteboard: {
          generalPasteboard: {
            stringForType: () => ({ isNil: () => board.text === null, js: board.text }),
            get clearContents() {
              return (board.text = null);
            },
            setDataForType: (data) => (board.picture = data),
          },
        },
      },
      ObjC = {
        import(name) {
          known.add(name);
          if (name === "stdlib")
            $.exit = (code) => {
              throw { code };
            };
        },
      };
    try {
      new Function("ObjC", "$", `${script}; return run;`)(ObjC, $)(args.map((arg) => Buffer.from(arg).toString()));
      return { code: 0, stdout: "", stderr: "" };
    } catch (e) {
      return { code: e.code ?? 1, stdout: "", stderr: String(e.message ?? "") };
    }
  };
  for (const [text, picture] of [
    [words, "png"],
    [words.replace(" and ", " or  "), "png"], // The same length and ends: as far as it looks.
    [`${words}!`, undefined],
    ["copied since", undefined],
  ]) {
    const board = { text };
    host.reset({
      appHome: "/tmp",
      window: { platform: "macos" },
      exec: async (_command, args) =>
        args[3].includes("writeToFileAtomically")
          ? { code: 0, stdout: "", stderr: "" }
          : mac(args[3], args.slice(4), board),
    });
    const held = await heldPicture();
    await held.back(words);
    assert.equal(board.picture, picture);
  }
});

test("a box that can't be read is taken for one with words in it, so none land in the middle of them", async () => {
  const rule = "─".repeat(40);
  for (const more of [
    { screen: `${rule}\n❯ half a question\n${rule}\n`, box: "unknown" },
    { unread: true, box: "draft" },
  ]) {
    const { cx, clip, ran, t } = start(more);
    if (more.unread) host.state.hc = async () => ({ code: 1, stdout: "", stderr: "" });
    find(pair(t), "to-hq-x").handlers.on_click({}, cx);
    await cx.job;
    assert.ok(ran().includes("terminal.send_key"));
    assert.equal(clip.all[0], "\nthe words\n\n");
  }
});

test("an empty box is seen at once, without the slow look", async () => {
  const rule = "─".repeat(40);
  let slow = 0;
  const { cx, t } = start({ screen: `${rule}\n❯ \n${rule}\n` });
  host.state.boxes = () => ((slow += 1), "draft");
  find(pair(t), "to-hq-x").handlers.on_click({}, cx);
  await cx.job;
  assert.equal(slow, 0);
});

test("while HQ waits at a prompt, nothing is typed: the words are copied and a note says so", async () => {
  const { cx, clip, notes, ran, t } = start({ terminals: [{ ...HQ, status: "blocked" }, NAV] });
  find(pair(t), "to-hq-x").handlers.on_click({}, cx);
  await cx.job;
  assert.ok(!ran().includes("terminal.paste"));
  assert.equal(clip.text, "the words\n\n");
  assert.match(notes[0].body, /copied/);
});

test("with no HQ on this computer, or nothing to ask about, Copy stands alone", () => {
  for (const terminals of [[NAV], [{ ...HQ, address: "work/t2" }]]) {
    const { t } = start({ terminals });
    assert.equal(find(pair(t), "to-hq-x"), null);
  }
  const { t } = start();
  assert.equal(find(pair(t, null), "to-hq-x"), null);
  assert.ok(find(pair(t), "copy-x"));
});

test("a card closes before the button on it goes to HQ", async () => {
  const { cx, ran, t } = start();
  let before = null;
  askButton(t, "y", "words", { box: 22, leaving: () => (before = ran()) }).handlers.on_click({}, cx);
  await cx.job;
  assert.deepEqual([before, ran()[0]], [[], "pane.focus"]);
});

test("a menu hands its words to the tabs, which type them once", async () => {
  const { cx, clip, ran } = start();
  askLater("from a menu", { name: "nav", address: "t7" });
  assert.deepEqual(ran(), ["tc-tabs.ask-hq"]);
  askNow(cx);
  await cx.job;
  assert.equal(host.state.focused.terminal, "t7");
  assert.equal(clip.all[0], "from a menu\n\n");
  const typed = clip.all.length;
  askNow(cx);
  assert.equal(clip.all.length, typed);
});

test("HQ is told which session is meant, and never offered itself", () => {
  start();
  assert.equal(aboutSession("t7"), "The session nav (t7)");
  assert.equal(aboutSession("t2"), null);
});

// ---- every Copy has it

// Each line of our code that copies words, and why it goes without Ask HQ or how it gets it. A new one fails until it's here: give it
// Ask HQ with `copyButton`, `copyMark`, `withAsk`, `offersCopy` or `askRow`, or say why it goes without.
const COPIES = {
  "shared/page.js": { "this.textOf(block)": "each `copies.at` below says" },
  "shared/select.js": { "typeof words": "copyMark draws the pair" },
  "shared/activity-view.js": {
    link: "a link that can't be opened, copied in place of opening it",
    "entryForChat(entry)": "copyButton draws the pair",
  },
  "shared/type-into.js": { words: "how the words get to a session", kept: "puts the clipboard back" },
  "shared/quotes.js": { exact: "Ctrl+C on selected words" },
  "shared/row-views.js": { text: "passes a row's copy on" },
  "mods/tc-changes/main.js": { "this.selectionSays(rows)": "copyButton draws the pair" },
  "mods/tc-docs/answers.js": { text: "a send that failed, copied so it isn't lost" },
  "mods/tc-docs/home-asked.js": { "ask.copy": "words to paste into another app" },
  "mods/tc-docs/main.js": { words: "Ctrl+C on selected words", link: "askRow stands under it" },
  "mods/tc-docs/pictures.js": { file: "Copy image failed, so its path", "picture.file": "askRow stands under it" },
  "mods/tc-menu/main.js": { "row.copies": "each `copies(` below says" },
  "mods/tc-notice/card.js": { command: "a command for the terminal" },
  "mods/tc-tabs/strip-notice.js": { command: "a command for the terminal" },
  "mods/tc-side/spaces.js": { login: "a sign-in name" },
  "mods/tc-side/inbox.js": { "one.note.trim()": "withAsk stands around it" },
};
// The two that copy for many: each use of them, and the same of it.
const SHARED = [
  [
    ["shared/page.js", "mods/tc-docs/main.js"],
    /\bcopies\.at\(\s*(.*)/g,
    {
      "id, code": "copyButton draws the pair",
      "`next-${doc.key}`": "a command for the terminal",
      "`words-${doc.key}`": "words for the session the button beside it types them to",
      "`title-${doc.key}`": "copyButton draws the pair",
      "`${at}-${id}`": "copyButton draws the pair",
      "`quote-": "copyButton draws the pair",
    },
  ],
  [
    ["mods/tc-menu/items.js"],
    /\bcopies\((.*)/g,
    {
      "label, words": "copyRows puts Ask HQ under it",
      '"Copy folder path"': "a pane's folder, for a terminal",
      '"Copy branch name"': "a branch, for a terminal",
    },
  ],
];
const { heldPicture } = await import("./clip-image.js");
const HERDR = new URL("../", import.meta.url);
test("each use of a Copy that several share has Ask HQ too, or a reason why not", () => {
  for (const [files, use, known] of SHARED) {
    const uses = files.flatMap((file) =>
        [...readFileSync(new URL(file, HERDR), "utf8").matchAll(use)].map(([, how]) => how),
      ),
      starts = Object.keys(known);
    assert.deepEqual(
      uses.filter((how) => !starts.some((start) => how.startsWith(start))),
      [],
    );
    assert.deepEqual(
      starts.filter((start) => !uses.some((how) => how.startsWith(start))),
      [],
    );
  }
});
test("every Copy of words has Ask HQ beside it, or a reason why not", () => {
  const files = ["shared", ...readdirSync(new URL("mods/", HERDR)).map((mod) => `mods/${mod}`)].flatMap((dir) => {
    try {
      return readdirSync(new URL(`${dir}/`, HERDR))
        .filter((name) => name.endsWith(".js"))
        .map((name) => `${dir}/${name}`);
    } catch {
      return []; // A file beside the mods.
    }
  });
  const missing = [],
    used = new Set();
  for (const file of files)
    for (const [, words] of readFileSync(new URL(file, HERDR), "utf8").matchAll(/\.write_to_clipboard\(\s*(.*)/g)) {
      const known = Object.keys(COPIES[file] ?? {})
        .sort((a, b) => b.length - a.length)
        .find((start) => words.startsWith(start));
      if (known) used.add(`${file} ${known}`);
      else missing.push(`${file}: write_to_clipboard(${words}`);
    }
  assert.deepEqual(missing, [], "a Copy without Ask HQ needs a line in COPIES (shared/ask-hq.test.mjs)");
  const listed = Object.entries(COPIES).flatMap(([file, lines]) => Object.keys(lines).map((line) => `${file} ${line}`));
  assert.deepEqual(
    listed.filter((line) => !used.has(line)),
    [],
    "a line in COPIES that no code has anymore",
  );
});
