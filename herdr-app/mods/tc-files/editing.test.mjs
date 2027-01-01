// Small edits in Files: nothing typed is ever lost, and nothing on disk is written over unseen.
// node --test herdr-app/mods/tc-files/editing.test.mjs
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dress } from "../../shared/look.js";
import { host, loadMod, find, findAll, style, text, theme } from "../../test/fake-host.mjs";
import { gate, slow } from "../../test/fake-modules/fs-at-once.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const STORE = "tcFileEdits",
  TYPING = Symbol.for("tc.typing"),
  ROOT = "C:/repos/api";
const slash = (path) => path.replaceAll("\\", "/");
let disk, home, clipboard;

// Each panel here is loaded afresh, which to keep-typing.js is a reload in the middle of what the last one typed.
const notReloaded = () => Object.assign(globalThis[TYPING]?.["tc-files"] ?? {}, { box: null, left: null });
let panels = null; // What the panels here share. An engine of its own (`engine`) has another.
beforeEach(() => {
  globalThis[STORE] = panels ??= globalThis[STORE];
  emptied();
  notReloaded();
  Object.assign(globalThis.tcWrote ?? {}, { since: Date.now() });
  disk = {};
  home = tempFolder("tc-files-edits-");
  clipboard = "";
});
// As a new script engine has it: nothing in memory.
function emptied() {
  Object.assign(globalThis[STORE] ?? {}, {
    drafts: new Map(),
    disk: new Map(),
    open: new Map(),
    saves: new Map(),
    jobs: new Map(),
    writing: null,
    lookedAt: 0,
    gap: 0,
  });
  for (const known of Object.values(globalThis[STORE] ?? {})) known?.clear?.();
}
// What's in the folder of unsaved edits, without those that say they're over.
const kept = () => {
  const folder = join(home, "unsaved-edits");
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .map((name) => JSON.parse(readFileSync(join(folder, name), "utf8")))
    .filter(({ isDone }) => !isDone);
};

// A context whose `settled` waits for all that was started, the timers of a moment included.
function clock() {
  const tasks = [];
  const cx = {
    timer: { every() {}, after: (_ms, fn) => tasks.push(Promise.resolve().then(() => fn(cx))) },
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    sleep: () => new Promise((resolve) => setImmediate(resolve)),
    spawn(task) {
      const done = task(cx);
      tasks.push(done);
      return done;
    },
    notify() {},
    stop_propagation() {},
    focus_handle: () => ({ focus() {}, is_focused: () => false }),
    read_from_clipboard: () => clipboard,
    write_to_clipboard() {},
  };
  const settled = async () => {
    while (tasks.length) await tasks.shift();
  };
  // A draw's own look at the folder isn't what's tested here, and it never ends without a real one.
  const drawing = { ...cx, spawn() {}, timer: { every() {}, after() {} } };
  return { cx, settled, drawing };
}
// Herdr's own call: it writes only where the file says what's expected, null for one that isn't there.
const writeTextFile = async (path, words, expected) => {
  const at = slash(path);
  if (at.startsWith(slash(home))) throw new Error("not in this test"); // Then it's written by the plain call.
  if ((disk[at] ?? null) !== expected) throw new Error("The file changed outside Herdr.");
  disk[at] = words;
};
async function filesPanel(state = {}) {
  host.reset({
    props: { bare: true },
    appHome: home,
    readTextFile: async (path) => disk[slash(path)] ?? null,
    writeTextFile,
    ...state,
  });
  const { default: Panel } = await loadMod("tc-files/main.js"),
    panel = new Panel(),
    { cx, settled, drawing } = clock(),
    draw = () => panel.render(drawing);
  panel.init({ bare: true }, drawing);
  Object.assign(panel, { root: ROOT, on: null, isRepo: true, loading: false, width: 440 });
  panel.context = { key: panel.key() };
  const open = async (path) => {
    panel.show({ path }, cx);
    await settled();
  };
  // As the editor does it: the words change, then it says so.
  const type = async (words, at = panel.code.value().length) => {
    const { code } = panel;
    code.set_selected_range(typeof at === "number" ? { start: at, end: at } : at);
    code.replace(words);
    code.listeners.change({}, cx);
    await settled();
  };
  const press = async (id) => {
    const part = find(draw(), id);
    assert.ok(part, `${id} is there`);
    if (panel.edit.now?.both) panel.edit.now.both.at = 0; // It was read first.
    part.handlers.on_click({ click_count: 1 }, cx);
    await settled();
  };
  const strip = () => text(find(draw(), "edit-strip") ?? {});
  const look = async () => {
    await panel.followPage(cx);
    await settled();
  };
  const key = (name, keystroke = name) =>
    draw().handlers.on_key_down(
      {
        key: name,
        keystroke,
        key_char: name.length === 1 ? name : undefined,
        modifiers: { control: keystroke.startsWith("ctrl-") },
      },
      cx,
    );
  const save = async () => {
    key("s", "ctrl-s");
    await settled();
  };
  return { panel, cx, settled, draw, drawing, key, open, type, press, strip, look, save };
}

test("the pencil says what it is before the file has loaded too", async () => {
  const { panel, draw, drawing } = await filesPanel();
  panel.show({ path: "a.js" }, drawing);
  assert.equal(find(draw(), "edit-file").tip, "Edit");
});

test("the pencil makes the file one you can type in, and Ctrl+S saves it with the line endings it had", async () => {
  disk[`${ROOT}/a.js`] = "\uFEFFone\r\ntwo\r\n";
  const { panel, settled, key, open, type, press, strip, save } = await filesPanel();
  await open("a.js");
  assert.equal(strip(), "");
  await press("edit-file");
  await type("three\n");
  assert.ok(strip().startsWith("Unsaved"), strip());
  assert.equal(disk[`${ROOT}/a.js`], "\uFEFFone\r\ntwo\r\n", "nothing is saved by itself");

  await save();
  assert.equal(disk[`${ROOT}/a.js`], "\uFEFFone\r\ntwo\r\nthree\r\n");
  assert.ok(strip().startsWith("Editing"), strip());
  assert.deepEqual(kept(), []);

  await press("edit-done");
  key("x");
  await settled();
  assert.ok(panel.code.value().includes("three"));
  assert.equal(disk[`${ROOT}/a.js`], "\uFEFFone\r\ntwo\r\nthree\r\n");
});

// Herdr gives the keyboard to what's under the press once its handlers are through, so a box that took it in there lost it again.
test("a double click gives the code the keyboard after the press, not during it", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const { panel, cx, settled, open } = await filesPanel();
  await open("a.js");
  panel.who.press = () => {};
  panel.pressCode({ click_count: 2 }, cx);
  assert.equal(panel.edit.now, null);
  await settled();
  assert.ok(panel.edit.now);
});

test("while you only read, a key changes nothing, and a dictation goes to the chat", async () => {
  disk[`${ROOT}/a.js`] = "one\ntwo\n";
  const { panel, open, key } = await filesPanel();
  await open("a.js");
  panel.code.set_selected_range({ start: 0, end: 3 });
  host.ran.length = 0;
  for (const name of ["x", "backspace", "enter"]) key(name);
  assert.deepEqual([panel.code.value(), host.ran, kept()], ["one\ntwo\n", [], []]);
  key("v", "ctrl-v");
  assert.deepEqual([panel.code.value(), host.ran], ["one\ntwo\n", [["tc-tabs.paste", undefined]]]);
});

test("what's typed right after the pencil, before the box is in its place, is in it", async () => {
  disk[`${ROOT}/a.js`] = "one\ntwo\n";
  const { panel, cx, settled, draw, key, open } = await filesPanel();
  await open("a.js");
  draw();
  panel.code.set_selected_range({ start: 4, end: 7 });
  panel.edit.start(cx, true);
  for (const name of ["x", "s", "backspace", "y"]) key(name);
  key("s", "ctrl-s");
  await settled();
  assert.equal(panel.code.value(), "one\nxy\n");
});

test("what you typed is there after you go elsewhere, and after a restart", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  disk[`${ROOT}/README.md`] = "# Api\n";
  const first = await filesPanel();
  await first.open("a.js");
  await first.press("edit-file");
  await first.type("two\n");
  await first.open("README.md");
  assert.deepEqual(
    kept().map(({ path, base, text }) => ({ path, base, text })),
    [{ path: `${ROOT}/a.js`, base: "one\n", text: "one\ntwo\n" }],
  );
  first.panel.show(null, first.cx);
  await first.settled();
  assert.ok(find(first.draw(), `unsaved-${ROOT}/a.js`), "it stands over the tree");
  assert.ok(find(first.draw(), "unsaved-files-bar"));
  await first.press(`unsaved-${ROOT}/a.js`);
  assert.equal(first.panel.code.value(), "one\ntwo\n");

  // A new engine, with only the disk to go by.
  Object.assign(globalThis[STORE], { drafts: new Map(), disk: new Map(), open: new Map(), jobs: new Map() });
  const next = await filesPanel();
  await next.open("a.js");
  assert.equal(next.panel.code.value(), "one\ntwo\n");
  assert.ok(next.strip().startsWith("Unsaved"));
  await next.save();
  assert.equal(disk[`${ROOT}/a.js`], "one\ntwo\n");
  assert.deepEqual(kept(), []);
});

test("a file somebody changed while you typed is never written over, and both versions show", async () => {
  const path = `${ROOT}/a.js`;
  for (const looked of [true, false]) {
    disk[path] = "1\n2\n3\n4\n5\n";
    const { panel, cx, draw, open, type, press, strip, look, save } = await filesPanel();
    await open("a.js");
    await press("edit-file");
    await type("mine", { start: 2, end: 3 });
    disk[path] = "1\n2\n3\n4\ntheirs\n";
    if (looked) {
      await look();
      assert.ok(strip().startsWith("Changed on disk while you typed"), strip());
    }
    await save(); // With no look yet, the write itself is turned down.
    assert.equal(disk[path], "1\n2\n3\n4\ntheirs\n");
    const both = text(find(draw(), "edit-both-list"));
    assert.ok(find(draw(), "edit-both-list-bar"));
    for (const word of ["mine", "theirs"]) assert.ok(both.includes(word), both);

    await press("edit-keep-both");
    assert.equal(panel.code.value(), "1\nmine\n3\n4\ntheirs\n");
    assert.equal(disk[path], "1\n2\n3\n4\ntheirs\n", "not saved until you say");
    await save();
    assert.equal(disk[path], "1\nmine\n3\n4\ntheirs\n");
    panel.show(null, cx);
  }
});

test("where both changed one line you pick, and what you let go can be put back", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "1\n2\n3\n";
  const { panel, draw, open, type, press, strip, look, save } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine", { start: 2, end: 3 });
  disk[path] = "1\ntheirs\n3\n";
  await look();
  await press("edit-both");
  assert.equal(find(draw(), "edit-keep-both"), null);
  await press("edit-disk");
  assert.equal(panel.code.value(), "1\ntheirs\n3\n");
  await press("edit-put-back");
  assert.equal(panel.code.value(), "1\nmine\n3\n");

  // It changes once more as "Save yours" is pressed: that version hasn't been seen either.
  disk[path] = "1\nagain\n3\n";
  await save();
  assert.equal(disk[path], "1\nagain\n3\n");
  disk[path] = "1\nand again\n3\n";
  await press("edit-mine");
  assert.equal(disk[path], "1\nand again\n3\n");
  await press("edit-mine");
  assert.equal(disk[path], "1\nmine\n3\n");
  assert.ok(strip().startsWith("Editing"), strip());
});

test("a file deleted while you typed keeps your words, and Save makes it again", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { panel, open, type, press, strip, look, save } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("two\n");
  delete disk[path];
  await look();
  assert.ok(strip().startsWith("Deleted while you typed"), strip());
  await open("b.js");
  await open("a.js");
  assert.equal(panel.code.value(), "one\ntwo\n");
  await save();
  assert.equal(disk[path], "one\ntwo\n");
});

test("a save that fails says why and keeps the words", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const { panel, draw, cx, open, type, press, save } = await filesPanel({
    writeTextFile: async () => {
      throw new Error("Access is denied.");
    },
  });
  await open("a.js");
  await press("edit-file");
  await type("two\n");
  await save();
  assert.ok(text(draw()).includes("Couldn't save itAccess is denied."));
  assert.equal(panel.code.value(), "one\ntwo\n");
  assert.equal(kept()[0].text, "one\ntwo\n");
});

test("what's typed while a save is under way is still to save, and its own words aren't taken for somebody else's", async () => {
  const path = `${ROOT}/a.js`,
    under = Promise.withResolvers();
  disk[path] = "one\n";
  const { panel, cx, settled, open, type, press, strip, look } = await filesPanel({
    writeTextFile: async (at, words, expected) => {
      await writeTextFile(at, words, expected);
      await under.promise;
    },
  });
  await open("a.js");
  await press("edit-file");
  await type("two\n");
  const saving = panel.edit.save(cx);
  await type("three\n");
  await look();
  assert.ok(strip().startsWith("Unsaved"), strip());
  under.resolve();
  await saving;
  await settled();
  assert.equal(disk[path], "one\ntwo\n");
  assert.ok(strip().startsWith("Unsaved"), strip());
  assert.deepEqual([kept()[0].base, kept()[0].text], ["one\ntwo\n", "one\ntwo\nthree\n"]);
});

test("Discard can be put back, and Esc never leaves the file with words unsaved", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const { panel, draw, cx, open, type, press, look, save } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("two\n");
  panel.edit.focus(panel.code);
  draw().handlers.on_key_down({ key: "escape", keystroke: "escape" }, cx);
  assert.equal(panel.code.value(), "one\ntwo\n");
  assert.ok(panel.edit.now);
  await press("edit-discard");
  assert.equal(panel.code.value(), "one\n");
  assert.deepEqual(kept(), []);
  // Even when the file changes in between.
  disk[`${ROOT}/a.js`] = "zero\none\n";
  await look();
  await press("edit-reload");
  assert.equal(panel.code.value(), "zero\none\n");
  await press("edit-put-back");
  assert.equal(panel.code.value(), "one\ntwo\n");
  assert.equal(kept().length, 1);
  await save();
  assert.equal(disk[`${ROOT}/a.js`], "zero\none\n", "and a save doesn't take out what came in meanwhile");
  assert.ok(find(draw(), "edit-both-list"));
});

test("two tabs on one file: the words are typed in one, and go along to the other", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const first = await filesPanel();
  await first.open("a.js");
  await first.press("edit-file");
  await first.type("two\n");
  notReloaded();
  const second = await filesPanel();
  await second.open("a.js");
  assert.equal(second.panel.code.value(), "one\n");
  assert.ok(second.strip().startsWith("You're editing this in another tab"), second.strip());
  await second.press("edit-here");
  assert.equal(second.panel.code.value(), "one\ntwo\n");
  // The first hears of it a moment later, and a key pressed there until then changes nothing that's kept.
  await first.type("late");
  first.panel.edit.tick(first.cx);
  await first.settled();
  assert.equal(first.panel.edit.now, null);
  await second.type("three\n");
  await second.save();
  assert.equal(disk[`${ROOT}/a.js`], "one\ntwo\nthree\n");
});

test("a Markdown page opens as code to edit, and stays code until its words are saved", async () => {
  disk[`${ROOT}/README.md`] = "# Api\n\nStart here.\n";
  const { panel, cx, settled, open, type, press, save } = await filesPanel();
  await open("README.md");
  assert.ok(panel.page);
  await press("edit-file");
  assert.ok(panel.edit.now && !panel.page);
  await type("More.\n");
  panel.showAs("page", cx);
  assert.ok(!panel.page);
  await save();
  panel.showAs("page", cx);
  await settled();
  assert.ok(panel.page.text.endsWith("More.\n"));
});

test("a file on another machine can't be edited", async () => {
  disk["/srv/api/a.js"] = "one\n";
  const { panel, draw, cx, open } = await filesPanel();
  Object.assign(panel, { root: "/srv/api", on: "box" });
  await open("a.js");
  find(draw(), "edit-file").handlers.on_click({}, cx);
  assert.equal(panel.edit.now, null);
});

test("a reload in the middle of an edit goes on with it, and tells your words from what changed on disk meanwhile", async () => {
  const path = `${ROOT}/a.js`;
  for (const typed of [true, false]) {
    disk[path] = "one\n";
    const first = await filesPanel();
    await first.open("a.js");
    await first.press("edit-file");
    if (typed) await first.type("two\n");
    disk[path] = "theirs\none\n";
    globalThis[STORE].open.get(path.toLowerCase()).build = {}; // The build the reload ended.

    const next = await filesPanel();
    // It asked for the file as it started, before this test hears what it starts. The folder's own look isn't what's tested.
    Object.assign(next.panel, { refresh() {}, file: null });
    next.panel.wasTyping.waits = false;
    next.panel.typeOn(next.cx);
    await next.settled();
    // The stand-in that had the keyboard hands it over as it's drawn (keep-typing.js).
    for (let i = 0; i < 3; i++) {
      const steps = [];
      next.panel.render({ ...next.cx, spawn() {}, timer: { every() {}, after: (_ms, fn) => steps.push(fn) } });
      for (const step of steps) step({ ...next.cx, spawn() {} });
      await next.settled();
    }
    assert.equal(next.panel.code.value(), typed ? "one\ntwo\n" : "one\n");
    assert.ok(next.strip().startsWith(typed ? "Changed on disk while you typed" : "Changed on disk"), next.strip());
    await next.save();
    assert.equal(disk[path], "theirs\none\n");
    if (typed) await next.press("edit-keep-both");
    else await next.press("edit-reload");
    assert.equal(next.panel.code.value(), typed ? "theirs\none\ntwo\n" : "theirs\none\n");
    await next.save();
    next.panel.show(null, next.cx);
    await next.settled();
    notReloaded();
  }
});

// ---- what a review found

test("a file that another tab has words in opens to read, however it was open before", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const a = await filesPanel();
  notReloaded();
  const b = await filesPanel();
  await b.open("a.js");
  await b.press("edit-file");
  await b.open("b.js");
  await a.open("a.js");
  await a.press("edit-file");
  await a.type("two\n");
  // As following another folder and back opens it: still marked as one to type in.
  b.panel.show({ path: "a.js", editing: true }, b.cx);
  await b.settled();
  assert.ok(b.strip().startsWith("You're editing this in another tab"), b.strip());
  await b.open("b.js");
  assert.equal(kept()[0].text, "one\ntwo\n");
  a.panel.edit.tick(a.cx);
  await a.settled();
  assert.equal(a.panel.code.value(), "one\ntwo\n");
  assert.ok(a.strip().startsWith("Unsaved"), a.strip());
});

test("what's typed as the panel reloads is kept at once, and also when its file never comes", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const first = await filesPanel();
  await first.open("a.js");
  await first.press("edit-file");
  first.panel.edit.focus(first.panel.code);
  await first.type("two\n");
  const next = await filesPanel(),
    stand = next.panel.wasTyping.input;
  stand.set_value("one\ntwo\nDURING\n");
  Object.assign(next.panel, { refresh() {}, file: null }); // As above.
  next.panel.wasTyping.waits = false;
  next.panel.typeOn(next.cx);
  await next.settled();
  assert.equal(next.panel.code.value(), "one\ntwo\nDURING\n");
  assert.equal(kept()[0].text, "one\ntwo\nDURING\n");

  next.panel.edit.focus(next.panel.code);
  const last = await filesPanel();
  last.panel.wasTyping.input.set_value("one\ntwo\nDURING\nmore\n");
  last.panel.wasTyping.waits = true; // Its file was asked for and never came, and then another was opened.
  last.panel.file = { ...last.panel.file, abs: `${ROOT}/b.js` };
  last.panel.typeOn(last.cx);
  await last.settled();
  assert.equal(kept()[0].text, "one\ntwo\nDURING\nmore\n");
});

test("the pencil never leaves a line selected for the first key to take, and a double click keeps its word", async () => {
  disk[`${ROOT}/a.js`] = "one\ntwo\nthree\n";
  const { panel, cx, settled, press } = await filesPanel();
  panel.show({ path: "a.js", line: 2 }, cx);
  await settled();
  assert.notDeepEqual(panel.code.selected_range(), { start: 4, end: 4 });
  await press("edit-file");
  assert.deepEqual(panel.code.selected_range(), { start: 4, end: 4 });
  panel.showToEdit(cx);
  await settled();
  assert.deepEqual(panel.code.selected_range(), { start: 4, end: 4 });

  panel.show({ path: "a.js" }, cx);
  await settled();
  panel.code.set_selected_range({ start: 4, end: 7 });
  panel.edit.start(cx, true);
  await settled();
  assert.deepEqual(panel.code.selected_range(), { start: 4, end: 7 });
});

test("a switch between light and dark keeps the words, the caret and the keyboard", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const { panel, cx, settled, open, type, press, strip } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("two\n");
  const { code } = panel;
  panel.edit.focus(code);
  code.set_selected_range({ start: 2, end: 2 });
  panel.codeColors = "of the other theme";
  let focused = 0;
  const { focus } = code.constructor.prototype;
  code.constructor.prototype.focus = function () {
    focused += this !== code;
  };
  try {
    const { theme } = await import("herdr");
    panel.recolorCode(theme(), cx);
    await settled();
  } finally {
    code.constructor.prototype.focus = focus;
  }
  assert.notEqual(panel.code, code);
  assert.equal(panel.code.value(), "one\ntwo\n");
  assert.deepEqual(panel.code.selected_range(), { start: 2, end: 2 });
  assert.equal(focused, 1);
  assert.ok(strip().startsWith("Unsaved"), strip());
  await type("three\n");
  assert.equal(kept()[0].text, "one\ntwo\nthree\n");
});

test("in a theme that isn't ours the box you type in is made once, in the colors the panel draws with", async () => {
  const names =
      "foreground muted accent accent_foreground blocked working border input canvas raised solid solid_foreground",
    pale = [...names.split(" "), ...Array.from({ length: 16 }, (_, i) => `ansi${i}`)].map((name) => [name, "#aabbcc"]),
    theme = {
      ...Object.fromEntries(pale),
      background: "#171717",
      chrome: "#101010",
      popover: "#252525",
      dim: "#555555",
    };
  disk[`${ROOT}/a.js`] = "one\n";
  const { panel, cx, settled, open, press } = await filesPanel({ theme });
  await open("a.js");
  await press("edit-file");
  const { code } = panel;
  panel.recolorCode(dress(theme), cx);
  await settled();
  assert.equal(panel.code, code);
});

test("an unsaved file of this computer opens from here, though the folder shown is another's with the same path", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const { panel, open, type, press } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("two\n");
  await open("b.js");
  assert.equal(panel.edit.others(ROOT, null)[0].inside, true);
  panel.on = "mac";
  assert.equal(panel.edit.others(ROOT, null)[0].inside, false);
});

test("Ctrl+Z can't go back past newer words, since each time they come in the code gets an editor of its own", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { panel, cx, settled, open, type, press, look } = await filesPanel();
  const anew = async (does, words) => {
    const { code } = panel;
    await does();
    assert.notEqual(panel.code, code);
    assert.ok(code.released ?? code.gone);
    assert.equal(panel.code.value(), words);
  };
  await open("a.js");
  disk[path] = "zero\none\n";
  await anew(async () => {
    await look();
  }, "zero\none\n");
  await press("edit-file");
  panel.code.set_selected_range({ start: 7, end: 7 });
  disk[path] = "first\nzero\none\n";
  await look();
  await anew(() => press("edit-reload"), "first\nzero\none\n");
  assert.deepEqual(panel.code.selected_range(), { start: 13, end: 13 }, "the caret stays in its line");
  await type("mine\n");
  disk[path] = "newest\nfirst\nzero\none\n";
  await look();
  await press("edit-both");
  await anew(() => press("edit-keep-both"), "newest\nfirst\nzero\none\nmine\n");
  disk[path] = "gone\n";
  await look();
  await press("edit-both");
  await anew(() => press("edit-disk"), "gone\n");
  await anew(() => press("edit-put-back"), "newest\nfirst\nzero\none\nmine\n");
});

test("words put back after a reload are still told from what somebody else wrote in the same place", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { draw, open, type, press, look, save } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine is longer\n");
  await press("edit-discard");
  disk[path] = "one\ntheirs\n";
  await look();
  await press("edit-reload");
  await press("edit-put-back");
  await save();
  assert.equal(disk[path], "one\ntheirs\n");
  assert.ok(find(draw(), "edit-both-list"));
});

test("after a reload you can take out what came in, and undo your own save", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\ntwo\n";
  const { panel, open, type, press, look, save, strip } = await filesPanel();
  const all = () => ({ start: 0, end: panel.code.value().length });
  await open("a.js");
  await press("edit-file");
  disk[path] = "one\nlog()\ntwo\n";
  await look();
  await press("edit-reload");
  await type("one\ntwo\n", all());
  assert.ok(strip().startsWith("Unsaved"), strip());
  assert.equal(kept()[0].text, "one\ntwo\n");
  await save();
  assert.equal(disk[path], "one\ntwo\n");
  await type("three\n");
  await save();
  await type("one\ntwo\n", all());
  assert.ok(strip().startsWith("Unsaved"), strip());
  await save();
  assert.equal(disk[path], "one\ntwo\n");
});

test("typing the very words somebody else saved goes on from theirs", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { panel, open, type, press, look, strip } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("tw");
  disk[path] = "one\ntwo\n";
  await look();
  assert.ok(strip().startsWith("Changed on disk while you typed"), strip());
  const { code } = panel;
  await type("o\n");
  assert.ok(strip().startsWith("Editing"), strip());
  assert.notEqual(panel.code, code);
  assert.deepEqual(kept(), []);
});

test("Keep both works when the other one changed the line endings too", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { open, type, press, look, save } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine\n");
  disk[path] = "THEIRS\r\none\r\n";
  await look();
  await save();
  await press("edit-keep-both");
  await save();
  assert.equal(disk[path], "THEIRS\r\none\r\nmine\r\n");
});

test("a double press on See both chooses nothing, and yours can always be saved", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { cx, settled, draw, open, type, press, look } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine\n");
  disk[path] = "zero\none\n";
  await look();
  await press("edit-both");
  find(draw(), "edit-keep-both").handlers.on_click({ click_count: 2 }, cx);
  await settled();
  assert.ok(find(draw(), "edit-both-list"));
  await press("edit-mine");
  assert.equal(disk[path], "one\nmine\n");
});

test("a file with words kept opens where they were typed, and has a row of its own only when the tree doesn't show it", async () => {
  disk[`${ROOT}/a.js`] = "one\ntwo\nthree\n";
  const { panel, draw, open, type, press } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("X", 7);
  await open("b.js");
  panel.width = 900; // Beside the tree.
  assert.ok(find(draw(), `unsaved-${ROOT}/a.js`));
  panel.treeRows = () => [{ path: "a.js", name: "a.js", depth: 0 }];
  assert.equal(find(draw(), `unsaved-${ROOT}/a.js`), null);
  await open("a.js");
  assert.deepEqual(panel.code.selected_range(), { start: 8, end: 8 });
});

test("a save finds out by itself that the file is gone", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { open, type, press, save, strip } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine\n");
  delete disk[path];
  await save();
  assert.ok(strip().startsWith("Deleted while you typed"), strip());
  await save();
  assert.equal(disk[path], "one\nmine\n");
});

test("newer words come in with the caret at the top of a file that starts with an empty line", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "\none\n";
  const { panel, open, type, press, look } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine\n");
  panel.code.set_selected_range({ start: 0, end: 0 });
  disk[path] = "\nONE\n";
  await look();
  await press("edit-both");
  await press("edit-disk");
  assert.deepEqual(panel.code.selected_range(), { start: 0, end: 0 });
});

test("what Use disk set aside outlasts a save and a later Discard", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { panel, open, type, press, look, save, strip } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("a paragraph\n");
  disk[path] = "ONE\n";
  await look();
  await press("edit-both");
  await press("edit-disk");
  assert.ok(strip().startsWith("Yours was set aside"), strip());
  await type("new\n");
  await save();
  assert.ok(strip().startsWith("Yours was set aside"), strip());
  await type("x");
  await press("edit-discard");
  assert.ok(strip().startsWith("Discarded"), strip());
  await press("edit-put-back");
  assert.equal(panel.code.value(), "ONE\nnew\nx");
  await press("edit-discard");
  assert.ok(strip().startsWith("Yours was set aside"), strip());
  await press("edit-put-back");
  assert.equal(panel.code.value(), "one\na paragraph\n");
  await save();
  assert.equal(disk[path], "ONE\nnew\n", "both show before it's written");
});

test("Put back waits for a save under way, so the next save can't take out somebody else's lines", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\ntwo\n";
  let go = null;
  const { panel, cx, settled, open, type, press, look } = await filesPanel({
    writeTextFile: async (at, words, expected) => {
      if (!slash(at).startsWith(slash(home))) await new Promise((done) => (go = done));
      await writeTextFile(at, words, expected);
    },
  });
  await open("a.js");
  await press("edit-file");
  await type("mine\n");
  disk[path] = "one\ntheirs\n";
  await look();
  await press("edit-both");
  await press("edit-disk");
  await type("x");
  const saving = panel.edit.save(cx);
  panel.edit.putBackThrown(cx);
  assert.equal(panel.edit.now.base, "one\ntheirs\n");
  go();
  await saving;
  await settled();
  assert.equal(disk[path], "one\ntheirs\nx");
  panel.edit.discard(cx);
  assert.equal(panel.edit.now.thrown[0].text, "one\ntwo\nmine\n");
});

test("a letter typed as an editor is replaced is kept, by Keep both and by the editor itself", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\ntwo\nthree\nfour\n";
  const { panel, cx, settled, open, type, press, look } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine", 0);
  disk[path] = "one\ntwo\nthree\nFOUR\n";
  await look();
  await press("edit-both");
  await type("Q", 4);
  await press("edit-keep-both");
  assert.equal(panel.code.value(), "mineQone\ntwo\nthree\nFOUR\n");
  const old = panel.code;
  panel.edit.renew(panel.edit.now.base, old.value(), cx);
  assert.notEqual(panel.code, old);
  old.replace("a"); // It had the keyboard at the last draw.
  panel.code.replace("b");
  await settled();
  assert.equal(panel.code.value(), "mineQabone\ntwo\nthree\nFOUR\n");
  assert.ok(old.released);
});

test("many places that differ come a page at a time, so the draw stays short", async () => {
  const path = `${ROOT}/a.js`,
    lines = Array.from({ length: 400 }, (_, i) => `line ${i};`);
  disk[path] = `${lines.join("\n")}\n`;
  const { draw, open, type, press, look } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine");
  disk[path] = `${lines.map((line, i) => (i % 5 ? line : line.toUpperCase())).join("\n")}\n`;
  await look();
  await press("edit-both");
  assert.ok(text(draw()).includes("Page 1 of 3"));
  assert.equal(find(draw(), "edit-page-back"), null);
  await press("edit-page-on");
  assert.ok(text(draw()).includes("Page 2 of 3"));
  await press("edit-page-back");
  assert.ok(find(draw(), "edit-both-list"));
});

test("Put back goes round everything set aside, however often it's thrown away again", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { panel, open, type, press, look, strip } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("mine\n");
  await press("edit-discard");
  await press("edit-put-back");
  await press("edit-discard");
  assert.ok(strip().startsWith("Discarded"), strip());
  disk[path] = "ONE\n";
  await look();
  await press("edit-reload");
  await press("edit-put-back");
  assert.equal(panel.code.value(), "one\nmine\n");
});

test("Done keeps what was set aside for the pencil", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  const { panel, open, type, press, look } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("a paragraph\n");
  disk[path] = "ONE\n";
  await look();
  await press("edit-both");
  await press("edit-disk");
  await press("edit-done");
  await press("edit-file");
  await press("edit-put-back");
  assert.equal(panel.code.value(), "one\na paragraph\n");
});

test("a letter to the old editor isn't lost to what comes right after it", async () => {
  const { theme } = await import("herdr");
  const again = {
    "another file": ({ panel, cx }) => panel.show({ path: "b.js" }, cx),
    "a switch between light and dark": ({ panel, cx }) => {
      panel.codeColors = "others";
      panel.recolorCode(theme(), cx);
    },
    Discard: ({ panel, cx }) => panel.edit.discard(cx),
    "a save": ({ panel, cx }) => panel.edit.save(cx),
  };
  for (const [name, does] of Object.entries(again)) {
    const path = `${ROOT}/a.js`;
    disk[path] = "one\ntwo\n";
    const it = await filesPanel(),
      { panel, cx, settled, open, type, press } = it;
    await open("a.js");
    await press("edit-file");
    await type("mine", 0);
    const old = panel.code;
    panel.edit.renew(panel.edit.now.base, old.value(), cx);
    old.replace("Q");
    await does(it);
    await settled();
    const words =
      name === "Discard"
        ? panel.edit.now.thrown[0].text
        : name === "a save"
          ? disk[path]
          : kept().find((one) => one.path === path)?.text;
    assert.equal(words, "mineQone\ntwo\n", name);
    await panel.show(null, cx);
    await settled();
    notReloaded();
    globalThis[STORE].drafts.clear();
  }
});

test("a letter to the old editor goes where the new one's typing began", async () => {
  const { theme } = await import("herdr");
  const path = `${ROOT}/a.js`;
  for (const [picked, does, words] of [
    [{ start: 0, end: 3 }, (code) => code.replace("ew"), "newbar\ntwo\n"],
    [{ start: 0, end: 3 }, () => {}, "nbar\ntwo\n"],
    [
      { start: 6, end: 6 },
      (code) => {
        code.set_selected_range({ start: 5, end: 6 });
        code.replace("");
      },
      "foobna\ntwo\n",
    ],
  ]) {
    disk[path] = "foobar\ntwo\n";
    const { panel, cx, settled, open, press } = await filesPanel();
    await open("a.js");
    await press("edit-file");
    const old = panel.code;
    old.set_selected_range(picked);
    panel.codeColors = "others";
    const jobs = [];
    panel.recolorCode(theme(), { ...cx, timer: { after: (_ms, job) => jobs.push(job) } });
    jobs[0](cx);
    old.replace("n");
    does(panel.code);
    await settled();
    assert.equal(panel.code.value().split("\n")[1], "two", "never on another line");
    if (picked.start !== 6) assert.equal(panel.code.value(), words);
    await panel.show(null, cx);
    await settled();
    notReloaded();
    globalThis[STORE].drafts.clear();
  }
});

test("Discard waits for a save under way", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\n";
  let go = null;
  const { panel, cx, settled, open, type, press } = await filesPanel({
    writeTextFile: async (at, words, expected) => {
      if (!slash(at).startsWith(slash(home))) await new Promise((done) => (go = done));
      await writeTextFile(at, words, expected);
    },
  });
  await open("a.js");
  await press("edit-file");
  await type("X\n");
  const saving = panel.edit.save(cx);
  panel.code.replace("Y\n");
  panel.edit.discard(cx);
  assert.equal(panel.code.value(), "one\nX\nY\n");
  go();
  await saving;
  await settled();
  assert.equal(disk[path], "one\nX\n");
});

test("keys typed before the box is there are kept, whatever comes next: another file, Done, or another tab", async () => {
  // `next` comes before the box is there, which here takes no time at all.
  const start = async (next) => {
    disk[`${ROOT}/a.js`] = "one\ntwo\n";
    disk[`${ROOT}/b.js`] = "b\n";
    const files = await filesPanel();
    await files.open("a.js");
    files.draw();
    files.panel.edit.start(files.cx);
    for (const letter of "xyz") files.key(letter);
    assert.equal(files.panel.place.keys, "xyz");
    next(files);
    return files;
  };
  const { settled } = await start(({ panel, cx }) => panel.show({ path: "b.js" }, cx));
  await settled();
  assert.deepEqual(
    kept().map(({ text }) => text),
    ["xyzone\ntwo\n"],
  );

  Object.assign(globalThis[STORE], { drafts: new Map(), disk: new Map(), open: new Map() });
  notReloaded();
  const done = await start(({ panel, cx }) => {
    panel.edit.stop(cx);
    assert.equal(panel.edit.now?.dirty, true, "it isn't left with words unsaved");
    assert.equal(panel.code.value(), "xyzone\ntwo\n");
  });
  await done.settled();
  assert.equal(done.panel.code.value(), "xyzone\ntwo\n", "and they're there once");
});

test("keys typed after the pencil on a page go into its code, which has to be read first", async () => {
  disk[`${ROOT}/a.md`] = "# One\n\ntwo\n";
  const { panel, cx, settled, draw, key, open } = await filesPanel();
  await open("a.md");
  draw();
  assert.ok(panel.page);
  panel.edit.start(cx);
  for (const name of ["x", "y", "backspace", "z"]) key(name);
  await settled();
  assert.equal(panel.code.value(), "xz# One\n\ntwo\n");
  // They went in once, and the next edit starts from what's there.
  key("s", "ctrl-s");
  await settled();
  panel.edit.stop(cx);
  await settled();
  draw();
  panel.edit.start(cx);
  await settled();
  assert.equal(panel.code.value(), "xz# One\n\ntwo\n");
  assert.equal(panel.edit.now.dirty, false);
  assert.equal(globalThis[STORE].drafts.size, 0);
});

test("a key while a page that couldn't be read is tried again isn't kept for a later edit", async () => {
  disk[`${ROOT}/a.md`] = "# One\n";
  const { panel, cx, settled, draw, key, open } = await filesPanel();
  await open("a.md");
  draw();
  const read = host.state.readTextFile;
  host.state.readTextFile = async () => Promise.reject(new Error("no"));
  panel.edit.start(cx);
  await settled();
  assert.ok(panel.fileError);
  host.state.readTextFile = read;
  panel.show({ ...panel.file }, cx);
  key("x");
  await settled();
  draw();
  if (!panel.edit.now) panel.edit.start(cx);
  await settled();
  assert.equal(panel.code.value(), "# One\n");
  assert.equal(globalThis[STORE].drafts.size, 0);
});

test("a file that opens with unsaved words leaves a key to the search box that has the keyboard", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const { panel, cx, settled, draw, key, open, type, press } = await filesPanel();
  await open("a.js");
  await press("edit-file");
  await type("two\n");
  panel.show(null, cx);
  await settled();
  panel.quickFocused = true;
  panel.show({ path: "a.js" }, cx);
  for (let i = 0; i < 200 && !panel.place; i++) await new Promise((done) => setImmediate(done));
  key("q");
  await settled();
  draw();
  assert.equal(panel.code.value(), "one\ntwo\n");
});

test("a reload before the box is there keeps the keys typed by then", async () => {
  const path = `${ROOT}/a.js`;
  disk[path] = "one\ntwo\n";
  const first = await filesPanel();
  await first.open("a.js");
  first.draw();
  first.panel.edit.start(first.cx);
  for (const letter of "xyz") first.key(letter);
  first.panel.place.view = null; // It stops where it is.
  globalThis[STORE].open.get(path.toLowerCase()).build = {};
  const next = await filesPanel(),
    [{ file }] = next.panel.saved.values();
  next.panel.show({ ...file }, next.cx);
  await next.settled();
  assert.equal(next.panel.code.value(), "xyzone\ntwo\n");
  assert.equal(next.panel.edit.now.dirty, true);
  assert.equal(disk[path], "one\ntwo\n");
});

test("keys taken back again before the box is there leave nothing unsaved", async () => {
  disk[`${ROOT}/a.js`] = "one\n";
  const { panel, cx, settled, draw, key, open } = await filesPanel();
  await open("a.js");
  draw();
  panel.edit.start(cx);
  key("x");
  assert.equal(globalThis[STORE].drafts.size, 1);
  key("backspace");
  assert.equal(globalThis[STORE].drafts.size, 0);
  await settled();
  assert.equal(panel.edit.now.dirty, false);
});

test("the pencil with Find open puts the caret at the match you're at", async () => {
  disk[`${ROOT}/a.js`] = Array.from({ length: 300 }, (_, i) => (i === 205 ? "  total();" : `let a${i};`)).join("\n");
  const { panel, cx, settled, draw, open } = await filesPanel();
  await open("a.js");
  draw();
  const { scroll, layout } = panel.code;
  scroll.offset = () => ({ x: 0, y: layout.topOfLine(198) });
  scroll.viewport_size = () => ({ width: 440, height: 600 });
  panel.code.goal = null;
  panel.find.start(cx, "total");
  draw();
  panel.code.goal = null; // As once that's drawn.
  panel.edit.start(cx);
  await settled();
  const { start, end } = panel.code.selected_range();
  assert.equal(start, end);
  assert.ok(panel.code.value().slice(start).startsWith("total();"));
});

test("Back's place is for the way back only: opened again from there, the file is at the line it's on by then", async () => {
  disk[`${ROOT}/a.js`] = Array.from({ length: 300 }, (_, i) => `let a${i};`).join("\n");
  disk[`${ROOT}/b.js`] = "b\n";
  const { panel, cx, settled, draw, open } = await filesPanel();
  await open("a.js");
  draw();
  const { file } = panel;
  panel.show({ path: "b.js", prev: file }, cx);
  await settled();
  draw();
  panel.goBack(cx);
  await settled();
  draw();
  const at = panel.code.code.offsetOf({ line: 199, at: 0 });
  panel.code.set_selected_range({ start: at, end: at });
  panel.code.scroll.y = panel.code.layout.topOfLine(195);
  assert.equal(panel.selectedLine(), 200);
  panel.showToEdit(cx);
  await settled();
  draw();
  assert.equal(panel.code.value().slice(0, panel.code.selected_range().end).split("\n").length, 200);
});

// On a busy Windows PC another program can hold a file for a moment, and the words came back at the next start (2026-12-31).
test("words you discarded stay gone though the disk refused to delete them, and hold up no other file's", async () => {
  const { panel, cx, settled, open, type } = await filesPanel(),
    { dropDraft, drafts, loadDrafts, writeDrafts } = await loadMod("tc-files/drafts.js"),
    sleep = cx.sleep,
    words = () =>
      kept()
        .map(({ text }) => text.split("\n").at(-1))
        .sort();
  for (const name of ["a.js", "b.js"]) {
    disk[`${ROOT}/${name}`] = "one\n";
    await open(name);
    panel.edit.start(cx);
    type(`${name} typed`);
    panel.edit.keep();
    await writeDrafts(sleep);
    await settled();
  }
  assert.deepEqual(words(), ["a.js typed", "b.js typed"]);
  // A program that has the file fully locked refuses both, and can let go of only one.
  const { through } = gate;
  for (const names of [["unlink", "readFile"], ["unlink"]]) {
    const busy = () => Promise.reject(new Error("The process cannot access the file (os error 32)"));
    gate.through = (name, args, work) => (name === "unlink" ? busy() : through(name, args, work));
    slow.read = names[1] ? busy : null;
    try {
      dropDraft(`${ROOT}/a.js`);
      if (names.length === 1) type(" on");
      panel.edit.keep();
      await writeDrafts(sleep);
    } finally {
      gate.through = through;
      slow.read = null;
    }
    // One that can be written says that its edit is over, until it can go.
    assert.deepEqual(words(), names.length === 1 ? ["b.js typed on"] : ["a.js typed", "b.js typed"]);
  }
  await writeDrafts(sleep);
  assert.deepEqual(words(), ["b.js typed on"]);
  Object.assign(globalThis[STORE], { drafts: new Map(), disk: new Map(), open: new Map(), jobs: new Map() });
  await loadDrafts(sleep);
  assert.deepEqual(
    drafts().map(({ text }) => text),
    ["one\nb.js typed on"],
  );
});

// Herdr swaps in a fresh script engine now and then, and for some seconds both have the folder of unsaved edits (2027-01-01).
const engine = async () => {
  delete globalThis[STORE];
  const { default: _panel, ...drafts } = await loadMod("tc-files/drafts.js");
  return drafts;
};
// Only once the other can't be there any more is a file of the folder deleted.
const isAlone = () => (globalThis.tcWrote.since = Date.now() - 60_000);
const sleep = () => new Promise((done) => setImmediate(done)),
  ONE = `${ROOT}/a.js`,
  textsOf = () =>
    kept()
      .map(({ text }) => text)
      .sort();
const refuses = (name, times = Infinity) => {
  const { through } = gate;
  let left = times;
  gate.through = (what, args, work) => {
    if (what === name && left-- > 0) throw new Error(`\`${args[0]}\` is outside every granted read root`);
    return through(what, args, work);
  };
  return () => (gate.through = through);
};

test("words typed in the old engine after the fresh one read the folder are there beside yours", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  await old.loadDrafts(sleep);
  old.keepDraft(ONE, "base", "base one");
  await old.writeDrafts(sleep);
  const fresh = await engine();
  await fresh.loadDrafts(sleep);
  assert.equal(fresh.draftOf(ONE).text, "base one");
  const mine = globalThis[STORE];
  await new Promise((done) => setTimeout(done, 2)); // Typed later, by the clock too.
  old.keepDraft(ONE, "base", "base one two three");
  await old.writeDrafts(sleep);
  await new Promise((done) => setTimeout(done, 2));
  fresh.keepDraft(ONE, "base", "base one!");
  await fresh.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["base one two three", "base one!"].sort());
  assert.deepEqual(
    fresh.asides(ONE).map(({ text }) => text),
    ["base one two three"],
  );
  // Put back, it's the edit, and is there once.
  fresh.keepDraft(ONE, "base", "base one two three");
  await fresh.writeDrafts(sleep);
  assert.deepEqual(fresh.asides(ONE), []);
  assert.deepEqual(textsOf(), ["base one two three", "base one two three"], "the old one can count on its own");
  isAlone();
  assert.equal(fresh.isDue(), true);
  await fresh.writeDrafts(sleep);
  assert.equal(fresh.isDue(), false);
  assert.deepEqual(textsOf(), ["base one two three"]);
  assert.equal(globalThis[STORE], mine);
});

test("and with nothing typed in the fresh one they take the place of what it read", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "base one");
  await old.writeDrafts(sleep);
  const fresh = await engine();
  await fresh.loadDrafts(sleep);
  await new Promise((done) => setTimeout(done, 2));
  old.keepDraft(ONE, "base", "base one two");
  await old.writeDrafts(sleep);
  globalThis[STORE].lookedAt = 0; // A second later.
  assert.equal(fresh.needsLook(), true);
  await fresh.writeDrafts(sleep);
  assert.equal(fresh.draftOf(ONE).text, "base one two");
  assert.deepEqual(fresh.asides(ONE), []);
  assert.deepEqual(textsOf(), ["base one two"]);
});

test("an edit that's open takes in what the old engine still had, and never over what you typed since", async () => {
  await loadMod("tc-files/main.js");
  const mine = (panels ??= globalThis[STORE]);
  for (const isTyped of [false, true]) {
    host.reset({ appHome: home, writeTextFile });
    const old = await engine();
    old.keepDraft(ONE, "one\n", "one\ntwo");
    await old.writeDrafts(sleep);
    globalThis[STORE] = mine;
    emptied();
    disk[ONE] = "one\n";
    const { panel, cx, settled, open, type, strip, save, press } = await filesPanel();
    await open("a.js");
    assert.equal(panel.code.value(), "one\ntwo");
    await new Promise((done) => setTimeout(done, 2));
    old.keepDraft(ONE, "one\n", "one\ntwo three");
    await old.writeDrafts(sleep);
    await new Promise((done) => setTimeout(done, 2));
    if (isTyped) await type("!");
    for (let i = 0; i < 3; i++) {
      globalThis[STORE].lookedAt = 0;
      panel.edit.tick(cx);
      await settled();
    }
    isAlone();
    panel.edit.tick(cx);
    await settled();
    globalThis.tcWrote.since = Date.now();
    assert.equal(panel.code.value(), isTyped ? "one\ntwo!" : "one\ntwo three");
    assert.deepEqual(textsOf(), isTyped ? ["one\ntwo three", "one\ntwo!"] : ["one\ntwo three"]);
    if (isTyped) {
      await save();
      assert.match(strip(), /Yours was set aside.*Put back/);
      await press("edit-put-back");
      assert.equal(panel.code.value(), "one\ntwo three");
      isAlone();
      panel.edit.tick(cx);
      await settled();
      assert.deepEqual(textsOf(), ["one\ntwo three"]);
      globalThis.tcWrote.since = Date.now();
    }
    panel.edit.leave(cx);
    await settled();
    rmSync(join(home, "unsaved-edits"), { recursive: true });
  }
});

test("a folder that can't be read as the panels start isn't taken for an empty one", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "typed yesterday");
  old.keepDraft(`${ROOT}/b.js`, "base", "another");
  await old.writeDrafts(sleep);
  const fresh = await engine(),
    { log } = console,
    opens = refuses("readdir");
  console.log = () => {};
  try {
    await fresh.loadDrafts(sleep);
    assert.deepEqual(fresh.drafts(), []);
    fresh.keepDraft(ONE, "base", "typed today"); // Nothing said that there was more.
    await fresh.writeDrafts(sleep);
  } finally {
    opens();
    console.log = log;
  }
  assert.deepEqual(textsOf(), ["another", "typed today", "typed yesterday"]);
  globalThis[STORE].lookedAt = 0;
  await fresh.writeDrafts(sleep);
  assert.deepEqual(
    fresh
      .drafts()
      .map(({ text }) => text)
      .sort(),
    ["another", "typed today"],
  );
  assert.deepEqual(
    fresh.asides(ONE).map(({ text }) => text),
    ["typed yesterday"],
  );
});

test("an edit that can't be read or says nothing we know is never written over", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "typed yesterday");
  await old.writeDrafts(sleep);
  const folder = join(home, "unsaved-edits"),
    [name] = readdirSync(folder),
    raw = () => readdirSync(folder).map((name) => readFileSync(join(folder, name), "utf8")),
    { log } = console;
  console.log = () => {};
  try {
    let fresh = await engine();
    slow.read = (file, ...how) =>
      file.endsWith(name) ? Promise.reject(new Error("os error 32")) : Promise.resolve(readFileSync(file, ...how));
    for (let i = 0; i < 6; i++) {
      fresh.keepDraft(ONE, "base", `typed today ${i}`);
      await fresh.writeDrafts(sleep);
    }
    slow.read = null;
    assert.equal(fresh.isBehind(), false);
    assert.deepEqual(textsOf(), ["typed today 5", "typed yesterday"]);
    // The next start can read both, and goes on with the last.
    fresh = await engine();
    await fresh.loadDrafts(sleep);
    assert.equal(fresh.draftOf(ONE).text, "typed today 5");
    assert.deepEqual(
      fresh.asides(ONE).map(({ text }) => text),
      ["typed yesterday"],
    );
    rmSync(folder, { recursive: true });
    fresh = await engine();
    await fresh.loadDrafts(sleep);
    writeFileSync(join(folder, name), '{"path":"cut off');
    fresh.keepDraft(ONE, "base", "typed today");
    await fresh.writeDrafts(sleep);
    assert.equal(raw().length, 2);
    assert.ok(raw().includes('{"path":"cut off'));
  } finally {
    slow.read = null;
    console.log = log;
  }
});

test("a letter typed in the last moment of an engine is on disk at once", async (t) => {
  const was = globalThis.tcEngine;
  t.after(() => (globalThis.tcEngine = was));
  disk[ONE] = "one\n";
  const { panel, cx, settled, open } = await filesPanel();
  await open("a.js");
  panel.edit.start(cx);
  await settled();
  const { after } = cx.timer;
  cx.timer.after = () => {}; // No wait ends, as in an engine that's gone.
  for (const [letter, held] of [
    ["t", [1]],
    ["w", []],
  ]) {
    globalThis.tcEngine = { held, ownAt: held.length ? undefined : Date.now() };
    const at = panel.code.value().length;
    panel.code.set_selected_range({ start: at, end: at });
    panel.code.replace(letter);
    panel.code.listeners.change({}, cx);
    for (let i = 0; i < 9; i++) await sleep();
    assert.deepEqual(textsOf(), [`one\n${letter === "t" ? "t" : "tw"}`]);
  }
  cx.timer.after = after;
  await settled();
});

test("one typed while the letter before it was being written is on disk too", async () => {
  host.reset({ appHome: home, writeTextFile });
  const drafts = await engine();
  drafts.keepDraft(ONE, "base", "S");
  slow.write = async () => {
    slow.write = null;
    drafts.keepDraft(ONE, "base", "Sh");
    await drafts.writeDrafts(sleep); // One is under way, so this says nothing of when it's there.
  };
  await drafts.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["Sh"]);
});

test("a look at the folder that took too long says nothing any more of what was written meanwhile", async (t) => {
  for (const isLook of [true, false]) {
    host.reset({ appHome: home, writeTextFile });
    const drafts = await engine(),
      held = Promise.withResolvers();
    drafts.keepDraft(ONE, "base", "S");
    await drafts.writeDrafts(sleep);
    drafts.keepDraft(ONE, "base", "Sh");
    const folder = join(home, "unsaved-edits"),
      [name] = readdirSync(folder),
      later = { path: ONE, base: "base", text: "from the old one", at: Date.now() + 50 };
    writeFileSync(join(folder, name), JSON.stringify(later));
    globalThis[STORE].lookedAt = isLook ? 0 : Date.now();
    slow.read = (...how) => {
      slow.read = null;
      const said = readFileSync(...how);
      return held.promise.then(() => said);
    };
    const first = drafts.writeDrafts(sleep);
    while (slow.read) await sleep();
    const { now } = Date;
    t.mock.method(Date, "now", () => now() + 6000); // Nobody waits for it that long.
    globalThis[STORE].jobs.delete("look");
    globalThis[STORE].lookedAt = Date.now();
    await drafts.writeDrafts(sleep);
    held.resolve();
    await first;
    t.mock.restoreAll();
    assert.equal(drafts.draftOf(ONE).text, "Sh");
    assert.deepEqual(textsOf(), ["Sh", "from the old one"]);
    rmSync(folder, { recursive: true });
  }
});

test("what you throw away or save isn't there again from a second copy, and an edit that came meanwhile stays", async () => {
  const folder = join(home, "unsaved-edits"),
    words = (text, more = {}) => JSON.stringify({ path: ONE, base: "base", text, at: 5, ...more });
  host.reset({ appHome: home, writeTextFile });
  const first = await engine();
  first.keepDraft(ONE, "base", "one");
  await first.writeDrafts(sleep);
  const [name] = readdirSync(folder),
    beside = (n) => join(folder, name.replace(".json", `-${n}.aside`));
  // A write nobody heard the end of was done again under another name.
  for (const n of [1, 2]) writeFileSync(beside(n), words("two"));
  writeFileSync(beside(3), words("one"));
  const drafts = await engine();
  await drafts.loadDrafts(sleep);
  assert.deepEqual(
    drafts.asides(ONE).map(({ text }) => text),
    ["two"],
  );
  drafts.dropDraft(ONE);
  isAlone();
  await drafts.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["two"]);

  drafts.keepDraft(ONE, "base", "two"); // Put back, and typed on.
  drafts.keepDraft(ONE, "base", "two three");
  await drafts.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["two three"]);

  globalThis.tcWrote.since = Date.now();
  drafts.dropDraft(ONE);
  await drafts.writeDrafts(sleep);
  assert.deepEqual(textsOf(), []);
  writeFileSync(join(folder, name), words("from the old one"));
  isAlone();
  await drafts.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["from the old one"]);
});

test("words set aside leave the disk only once the edit that has them now is there", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine(),
    { log } = console;
  old.keepDraft(ONE, "base", "typed in the old one");
  await old.writeDrafts(sleep);
  const fresh = await engine();
  fresh.keepDraft(ONE, "base", "typed in the fresh one");
  await fresh.writeDrafts(sleep);
  assert.equal(textsOf().length, 2);
  fresh.keepDraft(ONE, "base", "typed in the old one");
  isAlone();
  slow.write = () => Promise.reject(new Error("os error 32"));
  console.log = () => {};
  try {
    await fresh.writeDrafts(sleep);
  } finally {
    slow.write = null;
    console.log = log;
  }
  assert.deepEqual(textsOf(), ["typed in the fresh one", "typed in the old one"]);
  await fresh.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["typed in the old one"]);
});

test("the older of two stays aside, though it was written last", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  await old.loadDrafts(sleep);
  old.keepDraft(ONE, "base", "older");
  await new Promise((done) => setTimeout(done, 2));
  const fresh = await engine();
  fresh.keepDraft(ONE, "base", "newer");
  await fresh.writeDrafts(sleep);
  await old.writeDrafts(sleep);
  globalThis[STORE].lookedAt = 0;
  fresh.take(ONE, { build: fresh.BUILD });
  await fresh.writeDrafts(sleep);
  assert.equal(fresh.takesIn(ONE), null);
  assert.equal(fresh.draftOf(ONE).text, "newer");
  isAlone();
  await fresh.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["newer", "older"]);
});

test("the last letters, a save under way, and a draw: what comes from another engine waits for each", async () => {
  await loadMod("tc-files/main.js");
  const LONG = `${"one ".repeat(60_000)}\n`; // What's typed in a long file is kept a moment later.
  const mine = (panels ??= globalThis[STORE]);
  for (const how of ["a letter", "a save"]) {
    host.reset({ appHome: home, writeTextFile });
    const old = await engine();
    old.keepDraft(ONE, LONG, `${LONG}two`);
    await old.writeDrafts(sleep);
    globalThis[STORE] = mine;
    emptied();
    disk[ONE] = LONG;
    const { panel, cx, settled, open } = await filesPanel(),
      edit = panel.edit;
    await open("a.js");
    await new Promise((done) => setTimeout(done, 2));
    old.keepDraft(ONE, LONG, `${LONG}two three`);
    await old.writeDrafts(sleep);
    globalThis[STORE].lookedAt = 0;
    let draws = 0;
    edit.tick(cx); // This one reads it,
    await settled();
    if (how === "a letter") {
      // and a letter no timer has kept yet comes before the next.
      const { after } = cx.timer;
      cx.timer.after = () => {};
      const at = panel.code.value().length;
      panel.code.set_selected_range({ start: at, end: at });
      panel.code.replace("!");
      panel.code.listeners.change({}, cx);
      cx.timer.after = after;
    } else edit.now.saving = true;
    cx.notify = () => draws++;
    edit.tick(cx);
    assert.ok(draws > 0, "it's drawn");
    assert.equal(panel.code.value(), how === "a letter" ? `${LONG}two!` : `${LONG}two`);
    if (how === "a letter") assert.equal(edit.now.thrown.at(-1).text, `${LONG}two three`);
    else {
      edit.now.saving = false;
      edit.tick(cx);
      assert.equal(panel.code.value(), `${LONG}two three`);
    }
    await settled();
    edit.leave(cx);
    await settled();
    rmSync(join(home, "unsaved-edits"), { recursive: true });
  }
});

test("words that are only set aside are offered in their file, and Put back has them", async () => {
  await loadMod("tc-files/main.js");
  const mine = (panels ??= globalThis[STORE]);
  const old = await engine();
  host.reset({ appHome: home, writeTextFile });
  old.keepDraft(ONE, "one\n", "one\nfrom the old one");
  await old.writeDrafts(sleep);
  globalThis[STORE] = mine;
  emptied();
  disk[ONE] = "one\n";
  const { panel, cx, settled, open, press, strip, type, save } = await filesPanel(),
    opens = refuses("readdir"),
    { log } = console;
  console.log = () => {};
  await open("a.js");
  await press("edit-file");
  await type("new\n");
  opens();
  console.log = log;
  await save();
  await press("edit-done");
  panel.show(null, cx);
  await settled();
  const row = { path: "a.js", name: "a.js", dir: false, depth: 0 },
    dots = (one) => findAll(panel.treeRow(one, theme()), (n) => style(n, "rounded_full")).length;
  assert.equal(dots(row) - dots({ ...row, path: "b.js" }), 1, "its row in the tree has the dot");
  await open("a.js");
  assert.match(strip(), /You have unsaved edits here/);
  await press("edit-here");
  await press("edit-put-back");
  assert.equal(panel.code.value(), "one\nfrom the old one");
});

test("words typed in the fresh engine stay on disk when a Save or Discard from the old one lands after them", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "base one");
  await old.writeDrafts(sleep);
  const fresh = await engine();
  await fresh.loadDrafts(sleep);
  await new Promise((done) => setTimeout(done, 2));
  fresh.keepDraft(ONE, "base", "base one two");
  await fresh.writeDrafts(sleep);
  old.dropDraft(ONE);
  await old.writeDrafts(sleep);
  globalThis[STORE].lookedAt = 0;
  await fresh.writeDrafts(sleep);
  isAlone();
  for (let i = 0; i < 2; i++) await fresh.writeDrafts(sleep);
  assert.equal(fresh.isBehind(), false);
  assert.deepEqual(textsOf(), ["base one two"]);
});

test("the version before this one, which reads each .json there, finds only the edit you're on", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "typed in the old one");
  await old.writeDrafts(sleep);
  const fresh = await engine();
  fresh.keepDraft(ONE, "base", "the edit you're on");
  await fresh.writeDrafts(sleep);
  const folder = join(home, "unsaved-edits"),
    names = readdirSync(folder),
    plain = names.filter((name) => name.endsWith(".json"));
  assert.equal(names.length, 2);
  assert.deepEqual(
    plain.map((name) => JSON.parse(readFileSync(join(folder, name), "utf8")).text),
    ["the edit you're on"],
  );
});

test("what you throw away is gone at the next start, though its file couldn't be read for a while", async () => {
  const { log } = console,
    fails = () => Promise.reject(new Error("os error 32"));
  console.log = () => {};
  try {
    for (const how of ["in a row", "now and then"]) {
      host.reset({ appHome: home, writeTextFile });
      const drafts = await engine();
      isAlone();
      drafts.keepDraft(ONE, "base", "one");
      await drafts.writeDrafts(sleep);
      if (how === "in a row") drafts.dropDraft(ONE);
      for (let i = 0; i < 6; i++) {
        if (how === "now and then") drafts.keepDraft(ONE, "base", `one ${i}`);
        slow.read = fails;
        await drafts.writeDrafts(sleep);
        slow.read = null;
        if (how === "now and then") await drafts.writeDrafts(sleep);
      }
      drafts.dropDraft(ONE);
      for (let i = 0; i < 2; i++) await drafts.writeDrafts(sleep);
      assert.equal(drafts.isBehind(), false);
      assert.deepEqual(readdirSync(join(home, "unsaved-edits")), [], how);
    }
  } finally {
    slow.read = null;
    console.log = log;
  }
});

test("words taken in while they're being set aside aren't offered a second time", async () => {
  let held = null;
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "one");
  await old.writeDrafts(sleep);
  const fresh = await engine();
  await fresh.loadDrafts(sleep);
  fresh.take(ONE, { build: fresh.BUILD });
  await new Promise((done) => setTimeout(done, 2));
  old.keepDraft(ONE, "base", "one two");
  await old.writeDrafts(sleep);
  globalThis[STORE].lookedAt = 0;
  held = Promise.withResolvers();
  slow.write = (file) => file.endsWith(".aside") && held.promise;
  const job = fresh.writeDrafts(sleep);
  for (let i = 0; i < 20; i++) await sleep();
  assert.equal(fresh.takesIn(ONE)?.text, "one two");
  slow.write = null;
  held.resolve();
  await job;
  fresh.keepDraft(ONE, "base", "one two three");
  await fresh.writeDrafts(sleep);
  isAlone();
  for (let i = 0; i < 2; i++) await fresh.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["one two three"]);
});

test("one failed look at the folder is tried again a second later, however many wait for it", async () => {
  const { log } = console,
    opens = refuses("readdir");
  console.log = () => {};
  try {
    host.reset({ appHome: home, writeTextFile });
    const drafts = await engine();
    await Promise.all(Array.from({ length: 6 }, () => drafts.loadDrafts(() => new Promise(() => {}))));
    assert.equal(globalThis[STORE].gap, 1000);
  } finally {
    opens();
    console.log = log;
  }
});

test("any one call to the disk that fails costs no letter, though the engine ends right after", async () => {
  const { log } = console,
    { through } = gate,
    lost = [];
  console.log = () => {};
  try {
    for (const isFirst of [true, false])
      for (let stop = 1, isOver = false; !isOver; stop++) {
        host.reset({ appHome: home, writeTextFile });
        const drafts = await engine();
        await drafts.loadDrafts(sleep);
        if (!isFirst) {
          drafts.keepDraft(ONE, "base", "one");
          await drafts.writeDrafts(sleep);
        }
        let calls = 0,
          stopped = null;
        const fails = (name) => {
          if (++calls !== stop) return;
          stopped = name;
          throw new Error("out of memory");
        };
        gate.through = async (name, args, work) => {
          fails(name);
          return work();
        };
        slow.read = async (file, ...how) => {
          fails("readFile");
          return readFileSync(file, ...how);
        };
        slow.write = async () => fails("writeFile");
        drafts.keepDraft(ONE, "base", "one two");
        await drafts.writeDrafts(sleep);
        Object.assign(slow, { read: null, write: null });
        gate.through = through;
        if (stopped !== "writeFile" && !textsOf().includes("one two")) lost.push(`${isFirst} ${stop} ${stopped}`);
        isOver = !stopped;
        rmSync(join(home, "unsaved-edits"), { recursive: true, force: true });
      }
  } finally {
    Object.assign(slow, { read: null, write: null });
    gate.through = through;
    console.log = log;
  }
  assert.deepEqual(lost, []);
});

test("letters go on reaching the disk while an edit's own file can't be read, and go back there once it can", async () => {
  const { log } = console,
    folder = join(home, "unsaved-edits");
  host.reset({ appHome: home, writeTextFile });
  const drafts = await engine();
  isAlone();
  drafts.keepDraft(ONE, "base", "one");
  await drafts.writeDrafts(sleep);
  const [name] = readdirSync(folder);
  slow.read = async (file, ...how) => {
    if (file.endsWith(name)) throw new Error("os error 32");
    return readFileSync(file, ...how);
  };
  console.log = () => {};
  try {
    for (const text of ["one two", "one two three"]) {
      drafts.keepDraft(ONE, "base", text);
      await drafts.writeDrafts(sleep);
      assert.ok(textsOf().includes(text));
    }
  } finally {
    slow.read = null;
    console.log = log;
  }
  assert.equal(drafts.isDue(), true);
  for (let i = 0; i < 2; i++) await drafts.writeDrafts(sleep);
  assert.deepEqual(readdirSync(folder), [name]);
  assert.deepEqual(textsOf(), ["one two three"]);
  assert.equal(drafts.isDue(), false);
});

test("an edit that's thrown away in the old engine is gone in the fresh one too, where nobody had typed on", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "thrown away");
  await old.writeDrafts(sleep);
  const fresh = await engine();
  await fresh.loadDrafts(sleep);
  old.dropDraft(ONE);
  await old.writeDrafts(sleep);
  globalThis[STORE].lookedAt = 0;
  await fresh.writeDrafts(sleep);
  assert.equal(fresh.draftOf(ONE), null);
  assert.deepEqual(textsOf(), []);
});

test("set-aside words that become your edit are in its own place, where a version before this one finds them", async () => {
  const folder = join(home, "unsaved-edits");
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "from the old one");
  await old.writeDrafts(sleep);
  let fresh = await engine();
  fresh.keepDraft(ONE, "base", "mine");
  await fresh.writeDrafts(sleep);
  const [name] = readdirSync(folder).filter((name) => name.endsWith(".json"));
  fresh.dropDraft(ONE); // Saved.
  await fresh.writeDrafts(sleep);
  fresh = await engine();
  await fresh.loadDrafts(sleep);
  assert.equal(fresh.draftOf(ONE).text, "from the old one");
  isAlone();
  for (let i = 0; i < 2; i++) await fresh.writeDrafts(sleep);
  assert.deepEqual(readdirSync(folder), [name]);
  assert.deepEqual(textsOf(), ["from the old one"]);
});

test("a copy of your words stays when another engine wrote over the edit they were in", async () => {
  host.reset({ appHome: home, writeTextFile });
  const old = await engine(),
    its = globalThis[STORE];
  old.keepDraft(ONE, "base", "typed in the old one");
  await old.writeDrafts(sleep);
  const fresh = await engine();
  fresh.keepDraft(ONE, "base", "typed in the fresh one");
  await fresh.writeDrafts(sleep);
  isAlone(); // The old one is still there after the minute, and finds the copy.
  const [aside] = readdirSync(join(home, "unsaved-edits")).filter((name) => name.endsWith(".aside"));
  its.apart.set(ONE.toLowerCase(), [{ ...its.drafts.get(ONE.toLowerCase()), name: aside }]);
  await old.writeDrafts(sleep);
  assert.deepEqual(textsOf(), ["typed in the fresh one", "typed in the old one"]);
});

test("an engine that goes on in its second file is followed there, and that's one version and not two", async () => {
  const { log } = console,
    folder = join(home, "unsaved-edits");
  for (const isTyped of [true, false]) {
    host.reset({ appHome: home, writeTextFile });
    const old = await engine();
    old.keepDraft(ONE, "base", "a");
    await old.writeDrafts(sleep);
    const [name] = readdirSync(folder);
    slow.read = async (file, ...how) => {
      if (file.endsWith(name)) throw new Error("os error 32");
      return readFileSync(file, ...how);
    };
    console.log = () => {};
    try {
      old.keepDraft(ONE, "base", "a b");
      await old.writeDrafts(sleep);
      const fresh = await engine();
      if (isTyped) fresh.keepDraft(ONE, "base", "mine");
      await fresh.loadDrafts(sleep);
      await new Promise((done) => setTimeout(done, 2));
      old.keepDraft(ONE, "base", "a b c");
      await old.writeDrafts(sleep);
      globalThis[STORE].lookedAt = 0;
      await fresh.writeDrafts(sleep);
      if (isTyped)
        assert.deepEqual(
          fresh.asides(ONE).map(({ text }) => text),
          ["a b c"],
        );
      slow.read = null;
      isAlone();
      for (let i = 0; i < 3; i++) await fresh.writeDrafts(sleep);
      assert.ok(textsOf().includes("a b c"), `${textsOf()}`);
    } finally {
      slow.read = null;
      console.log = log;
    }
    Object.assign(globalThis.tcWrote, { since: Date.now() });
    rmSync(folder, { recursive: true });
  }
});

test("letters go on reaching the disk while nobody can say what's there", async () => {
  const { log } = console,
    { through } = gate,
    lost = [];
  console.log = () => {};
  try {
    for (const broken of [["readFile"], ["exists"], ["readFile", "exists"], ["unlink"], ["mkdir"]])
      for (const isFirst of [true, false]) {
        host.reset({ appHome: home, writeTextFile });
        const drafts = await engine();
        await drafts.loadDrafts(sleep);
        if (!isFirst) {
          drafts.keepDraft(ONE, "base", "one");
          await drafts.writeDrafts(sleep);
        }
        const fails = (name) => {
          if (broken.includes(name)) throw new Error("out of memory");
        };
        gate.through = async (name, args, work) => (fails(name), work());
        slow.read = async (file, ...how) => (fails("readFile"), readFileSync(file, ...how));
        let text = "one";
        for (let i = 0; i < 5; i++) {
          drafts.keepDraft(ONE, "base", (text += "!"));
          await drafts.writeDrafts(sleep);
        }
        slow.read = null;
        gate.through = through;
        if (!textsOf().includes(text)) lost.push(`${broken} ${isFirst ? "a first edit" : "one that's there"}`);
        rmSync(join(home, "unsaved-edits"), { recursive: true, force: true });
      }
  } finally {
    slow.read = null;
    gate.through = through;
    console.log = log;
  }
  assert.deepEqual(lost, []);
});

test("set-aside words that became your edit stay when a Discard from the old engine lands after", async () => {
  const folder = join(home, "unsaved-edits");
  host.reset({ appHome: home, writeTextFile });
  const old = await engine();
  old.keepDraft(ONE, "base", "the old one's");
  await old.writeDrafts(sleep);
  const [name] = readdirSync(folder),
    newer = { path: ONE, base: "base", text: "set aside, and newer", at: Date.now() + 5 };
  writeFileSync(join(folder, name.replace(".json", `-${newer.at.toString(36)}.aside`)), JSON.stringify(newer));
  const fresh = await engine();
  await fresh.writeDrafts(sleep);
  assert.equal(fresh.draftOf(ONE).text, newer.text);
  old.dropDraft(ONE);
  await old.writeDrafts(sleep);
  globalThis[STORE].lookedAt = 0;
  await fresh.writeDrafts(sleep);
  isAlone();
  for (let i = 0; i < 3; i++) await fresh.writeDrafts(sleep);
  assert.ok(textsOf().includes(newer.text), `${textsOf()}`);
});

test("words you threw away go though nobody can read their file, and hold a restart only while another engine can be there", async () => {
  const { log } = console;
  host.reset({ appHome: home, writeTextFile });
  const drafts = await engine();
  drafts.keepDraft(ONE, "base", "thrown away");
  await drafts.writeDrafts(sleep);
  console.log = () => {};
  slow.read = async () => {
    throw new Error("os error 32");
  };
  try {
    drafts.dropDraft(ONE);
    for (let i = 0; i < 2; i++) await drafts.writeDrafts(sleep);
    assert.equal(drafts.isBehind(), true);
    isAlone();
    for (let i = 0; i < 2; i++) await drafts.writeDrafts(sleep);
    assert.equal(drafts.isBehind(), false);
  } finally {
    slow.read = null;
    console.log = log;
  }
  await drafts.writeDrafts(sleep);
  assert.deepEqual(readdirSync(join(home, "unsaved-edits")), []);
});

test("words put back and thrown away before the folder could be listed are gone for good", async () => {
  const { log } = console;
  host.reset({ appHome: home, writeTextFile });
  const before = await engine();
  before.keepDraft(ONE, "base", "yesterday");
  await before.writeDrafts(sleep);
  await new Promise((done) => setTimeout(done, 2));
  const opens = refuses("readdir"),
    drafts = await engine();
  console.log = () => {};
  try {
    for (const text of ["today", null, "yesterday", null]) {
      if (text) drafts.keepDraft(ONE, "base", text);
      else drafts.dropDraft(ONE);
      await drafts.writeDrafts(sleep);
    }
  } finally {
    opens();
    console.log = log;
  }
  isAlone();
  for (let i = 0; i < 3; i++) {
    globalThis[STORE].lookedAt = 0;
    await drafts.writeDrafts(sleep);
  }
  assert.equal(drafts.draftOf(ONE), null);
  assert.deepEqual(textsOf(), []);
});
