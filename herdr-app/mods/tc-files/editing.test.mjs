// Small edits in Files: nothing typed is ever lost, and nothing on disk is written over unseen.
// node --test herdr-app/mods/tc-files/editing.test.mjs
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { dress } from "../../shared/look.js";
import { host, loadMod, find, text } from "../../test/fake-host.mjs";
import { gate, slow } from "../../test/fake-modules/fs-at-once.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const STORE = "tcFileEdits",
  TYPING = Symbol.for("tc.typing"),
  ROOT = "C:/repos/api";
const slash = (path) => path.replaceAll("\\", "/");
let disk, home, clipboard;

// Each panel here is loaded afresh, which to keep-typing.js is a reload in the middle of what the last one typed.
const notReloaded = () => Object.assign(globalThis[TYPING]?.["tc-files"] ?? {}, { box: null, left: null });
beforeEach(() => {
  // As a new script engine has it: nothing in memory.
  Object.assign(globalThis[STORE] ?? {}, {
    drafts: new Map(),
    disk: new Map(),
    open: new Map(),
    saves: new Map(),
    jobs: new Map(),
    writing: null,
  });
  notReloaded();
  disk = {};
  home = tempFolder("tc-files-edits-");
  clipboard = "";
});
const kept = () => {
  try {
    return readdirSync(join(home, "unsaved-edits")).map((name) =>
      JSON.parse(readFileSync(join(home, "unsaved-edits", name), "utf8")),
    );
  } catch {
    return [];
  }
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
    assert.deepEqual(words(), ["a.js typed", names.length === 1 ? "b.js typed on" : "b.js typed"]);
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
