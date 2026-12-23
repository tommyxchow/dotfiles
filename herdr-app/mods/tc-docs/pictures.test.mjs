import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { div } from "../../test/fake-modules/gpui-kit.mjs";
import { host, loadMod, find, findAll, text, theme, style } from "../../test/fake-host.mjs";

const { Pictures, copyPicture } = await loadMod("tc-docs/pictures.js");
const settle = () => new Promise((resolve) => setImmediate(resolve));
const PICTURE = { id: "doc|3", path: "docs-images/ab-cd.png", file: "C:/work/docs/it's a “plan”.png" }, SIZE = { wide: 600, high: 400 };

// `code` is what the system's tool ends with.
function board({ platform = "windows", code = 0, ...picture } = {}) {
  const said = { text: null, ran: [], back: 0, waits: [], focused: true };
  host.reset({ appHome: "C:\\Users\\O'Neil\\herdr", window: { platform }, exec: async (...call) => { said.ran.push(call); return { code, stdout: "", stderr: code ? "It broke.\nat line 1" : "" }; } });
  const cx = { notify() {}, stop_propagation() {}, write_to_clipboard: (words) => { said.text = words; }, spawn: (run) => { run(cx); }, sleep: () => new Promise((done) => said.waits.push(done)), focus_handle: () => ({ focus() {}, is_focused: () => said.focused }), timer: { after() {} } };
  const pictures = new Pictures(cx, () => { said.back++; }), one = { ...PICTURE, ...picture };
  return { pictures, said, cx, one, menu: () => pictures.menu.place(theme(), { x: 100, y: 50 }, { width: 1000, height: 800 }, 1) };
}
const boxed = (made, size = SIZE) => made.pictures.frame(theme(), div().id("frame"), made.one, size);
const press = (node, cx) => node.handlers.on_click({}, cx);
const button = (made) => find(boxed(made), `copy-${made.one.id}`);
const shown = (made) => style(find(boxed(made), `copy-at-${made.one.id}`), "opacity");
const checked = (made) => style(find(boxed(made), `copy-${made.one.id}-check`), "w") > 0;

test("the button shows with the pointer on the picture, and turns to a check only once the picture is copied", async () => {
  const made = board(), { said, cx } = made;
  assert.equal(shown(made), 0);
  boxed(made).handlers.on_hover(true, cx); assert.equal(shown(made), 1);
  press(button(made), cx);
  assert.deepEqual([said.ran.length, checked(made)], [1, false], "not before the system has it");
  press(button(made), cx); assert.equal(said.ran.length, 1, "nor twice at once");
  boxed(made).handlers.on_hover(false, cx); assert.equal(shown(made), 1, "it stays until that's known");
  await settle();
  assert.deepEqual([checked(made), shown(made)], [true, 1]);
  said.waits.forEach((done) => done()); await settle();
  assert.deepEqual([checked(made), shown(made)], [false, 0]);
});

test("Windows is given the path as numbers, so a quote in it ends nothing, and a Mac as an argument", async () => {
  const made = board(); press(button(made), made.cx);
  const [program, args] = made.said.ran[0], script = args.at(-1), given = /\[char\[\]\]\(([\d,]+)\)/.exec(script)[1];
  assert.equal(String.fromCharCode(...given.split(",").map(Number)), "C:/Users/O'Neil/herdr/docs-images/ab-cd.png", "Herdr's copy, which is what's on screen");
  assert.ok(program === "powershell" && args.includes("-STA") && !script.includes("Neil"));
  const mac = board({ platform: "macos" }); press(button(mac), mac.cx);
  assert.deepEqual([mac.said.ran[0][0], mac.said.ran[0][1].at(-1)], ["osascript", "C:/Users/O'Neil/herdr/docs-images/ab-cd.png"]);
});

test("a picture that can't be copied leaves its path to paste, says so, and shows no check", async () => {
  const made = board({ code: 1 }), notes = []; host.state.notify = (note) => notes.push(note.title);
  press(button(made), made.cx); await settle();
  assert.deepEqual([made.said.text, checked(made)], [PICTURE.file, false]);
  assert.equal(notes.length, 1);
  press(button(made), made.cx); assert.equal(made.said.ran.length, 2, "and it can be tried again");
});

test("one asked for while another is being copied goes after it, so the last one is what's there", async () => {
  const made = board(), { pictures, said, cx } = made, other = { id: "doc|5", path: "docs-images/ef.png", file: "C:/work/docs/other.png" };
  const last = () => said.ran.map(([, args]) => (/\[char\[\]\]\(([\d,]+)\)/.exec(args.at(-1))[1].endsWith("101,102,46,112,110,103") ? "other" : "first"));
  press(button(made), cx); pictures.copy(other, cx);
  await settle();
  assert.deepEqual([last(), pictures.done, pictures.busy], [["first", "other"], "doc|5", null]);
  press(button(made), cx); pictures.copyPath(other, cx); said.text = null;
  await settle();
  assert.equal(said.text, other.file, "a path as well");
});

test("a menu left behind by a click elsewhere doesn't take the keyboard back", () => {
  const { pictures, said, cx, one } = board();
  pictures.ask(one, { position: { x: 400, y: 300 } }, cx); pictures.menu.closeIfLeft(cx);
  said.focused = false; pictures.menu.closeIfLeft(cx);
  assert.deepEqual([pictures.menu.open, said.back], [false, 0]);
});

test("a right click offers the image and its path, and an SVG only its path", async () => {
  const made = board(), { said, cx, pictures } = made;
  boxed(made).handlers["on_mouse_down right"]({ position: { x: 400, y: 300 } }, cx);
  assert.ok(pictures.menu.open);
  press(find(made.menu(), "picture-path"), cx);
  assert.deepEqual([said.text, pictures.menu.open, said.back, checked(made)], [PICTURE.file, false, 1, true]);
  boxed(made).handlers["on_mouse_down right"]({ position: { x: 400, y: 300 } }, cx);
  press(find(made.menu(), "picture-image"), cx); assert.equal(said.ran.length, 1);

  const svg = board({ path: "docs-images/ab.svg" });
  svg.pictures.ask(svg.one, { position: { x: 400, y: 300 } }, svg.cx);
  assert.deepEqual([find(svg.menu(), "picture-image"), text(find(svg.menu(), "picture-path")), button(svg)], [null, "Copy path", null]);
});

test("the menu opens at the pointer, and the other way by the page's right and bottom edges", () => {
  const made = board(), at = (x, y) => { made.pictures.ask(made.one, { position: { x, y } }, made.cx); const menu = made.menu(); return [style(menu, "left"), style(menu, "top")]; };
  assert.deepEqual(at(400, 300), [300, 250]);
  const [left, top] = at(1090, 845);
  assert.ok(left < 990 && left + 150 <= 992 && top < 795 && top + 70 <= 800);

  const slides = (y) => { at(400, y); made.pictures.menu.up = false; return style(findAll(made.menu(), (n) => /-list$/.test(n.elementId ?? ""))[0], "top"); };
  assert.deepEqual([slides(300), slides(845)], [-4, 4], "and it comes out of the pointer on either side");
});

test("a badge has no button, and still has the menu", () => {
  const made = board();
  for (const size of [{ wide: 119, high: 400 }, { wide: 400, high: 119 }]) assert.equal(find(boxed(made, size), `copy-${made.one.id}`), null);
  assert.ok(boxed(made, { wide: 90, high: 20 }).handlers["on_mouse_down right"]);
  assert.ok(find(boxed(made, { wide: 600, high: null }), `copy-${made.one.id}`), "one whose size can't be read has it");
  assert.ok(find(boxed(made, { wide: 120, high: 120 }), `copy-${made.one.id}`));
});

// It replaces what's on the clipboard, so it runs only where nobody has anything there.
test("the system's own tool puts the picture on the clipboard, and says when it can't", { skip: !process.env.CI && "it would replace your clipboard" }, async () => {
  const system = (cmd, args) => new Promise((done) => execFile(cmd, args, (error, stdout, stderr) => done({ code: error ? 1 : 0, stdout, stderr }))), windows = process.platform === "win32";
  host.reset({ exec: system });
  const folder = mkdtempSync(join(tmpdir(), "docs-picture-")), path = join(folder, "it's a “plan” $(1).png"), broken = join(folder, "broken.png");
  try {
    writeFileSync(path, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEUlEQVR42mM4oaHxH4YZkDkAoS0Mi0JpVagAAAAASUVORK5CYII=", "base64")); writeFileSync(broken, "no");
    await copyPicture(path, windows ? "windows" : "macos");
    const seen = await (windows ? system("powershell", ["-NoProfile", "-STA", "-Command", "Add-Type -AssemblyName PresentationCore; $i = [Windows.Clipboard]::GetImage(); \"$($i.PixelWidth)x$($i.PixelHeight)\""])
      : system("osascript", ["-l", "JavaScript", "-e", 'ObjC.import("AppKit"); const i = $.NSBitmapImageRep.imageRepWithData($.NSPasteboard.generalPasteboard.dataForType("public.png")); `${i.pixelsWide}x${i.pixelsHigh}`']));
    assert.equal(seen.stdout.trim(), "3x2", seen.stderr);
    await assert.rejects(copyPicture(broken, windows ? "windows" : "macos"));
  } finally { rmSync(folder, { recursive: true }); }
});
