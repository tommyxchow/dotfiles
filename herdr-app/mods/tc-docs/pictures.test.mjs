import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { div } from "../../test/fake-modules/gpui-kit.mjs";
import { host, loadMod, find, text, theme, style } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const { Pictures, copyPicture } = await loadMod("tc-docs/pictures.js");
const { heldPicture } = await import("../../shared/clip-image.js");
const settle = () => new Promise((resolve) => setImmediate(resolve));
const PICTURE = { id: "doc|3", path: "docs-images/ab-cd.png", file: "C:/work/docs/it's a “plan”.png" },
  SIZE = { wide: 600, high: 400 };

// `code` is what the system's tool ends with.
function board({ platform = "windows", code = 0, ...picture } = {}) {
  const said = { text: null, ran: [], back: 0, waits: [], focused: true };
  host.reset({
    appHome: "C:\\Users\\O'Neil\\herdr",
    window: { platform },
    exec: async (...call) => {
      said.ran.push(call);
      return { code, stdout: "", stderr: code ? "It broke.\nat line 1" : "" };
    },
  });
  const cx = {
    bind_keys() {},
    notify() {},
    stop_propagation() {},
    write_to_clipboard: (words) => {
      said.text = words;
    },
    spawn: (run) => {
      run(cx);
    },
    sleep: () => new Promise((done) => said.waits.push(done)),
    focus_handle: () => ({ focus() {}, is_focused: () => said.focused }),
    timer: { after() {} },
  };
  const pictures = new Pictures(cx, () => {
      said.back++;
    }),
    one = { ...PICTURE, ...picture };
  return {
    pictures,
    said,
    cx,
    one,
    menu: () => pictures.menu.place(theme(), { x: 100, y: 50 }, { width: 1000, height: 800 }, 1),
  };
}
const boxed = (made, size = SIZE) => made.pictures.frame(theme(), div().id("frame"), made.one, size);
const press = (node, cx) => node.handlers.on_click({}, cx);
const button = (made) => find(boxed(made), `copy-${made.one.id}`);
const shown = (made) => style(find(boxed(made), `copy-at-${made.one.id}`), "opacity");
const checked = (made) => style(find(boxed(made), `copy-${made.one.id}-check`), "w") > 0;

test("the button shows with the pointer on the picture, and turns to a check only once the picture is copied", async () => {
  const made = board(),
    { said, cx } = made;
  assert.equal(shown(made), 0);
  boxed(made).handlers.on_hover(true, cx);
  assert.equal(shown(made), 1);
  press(button(made), cx);
  assert.deepEqual([said.ran.length, checked(made)], [1, false], "not before the system has it");
  press(button(made), cx);
  assert.equal(said.ran.length, 1, "nor twice at once");
  boxed(made).handlers.on_hover(false, cx);
  assert.equal(shown(made), 1, "it stays until that's known");
  await settle();
  assert.deepEqual([checked(made), shown(made)], [true, 1]);
  said.waits.forEach((done) => done());
  await settle();
  assert.deepEqual([checked(made), shown(made)], [false, 0]);
});

test("Windows is given the path as numbers, so a quote in it ends nothing, and a Mac as an argument", async () => {
  const made = board();
  press(button(made), made.cx);
  const [program, args] = made.said.ran[0],
    script = args.at(-1),
    given = /\[char\[\]\]\(([\d,]+)\)/.exec(script)[1];
  assert.equal(
    String.fromCharCode(...given.split(",").map(Number)),
    "C:/Users/O'Neil/herdr/docs-images/ab-cd.png",
    "Herdr's copy, which is what's on screen",
  );
  assert.ok(program === "powershell" && args.includes("-STA") && !script.includes("Neil"));
  const mac = board({ platform: "macos" });
  press(button(mac), mac.cx);
  assert.deepEqual(
    [mac.said.ran[0][0], mac.said.ran[0][1].at(-1)],
    ["osascript", "C:/Users/O'Neil/herdr/docs-images/ab-cd.png"],
  );
});

test("a picture that can't be copied leaves its path to paste, says so, and shows no check", async () => {
  const made = board({ code: 1 }),
    notes = [];
  host.state.notify = (note) => notes.push(note.title);
  press(button(made), made.cx);
  await settle();
  assert.deepEqual([made.said.text, checked(made)], [PICTURE.file, false]);
  assert.equal(notes.length, 1);
  press(button(made), made.cx);
  assert.equal(made.said.ran.length, 2, "and it can be tried again");
});

// These replace what's on the clipboard, so they run only where nobody has anything there.
const REAL = {
    skip: !["win32", "darwin"].includes(process.platform)
      ? "it copies with a tool of Windows or the Mac"
      : !process.env.CI && "it would replace your clipboard",
  },
  windows = process.platform === "win32",
  system = (cmd, args) =>
    new Promise((done) =>
      execFile(cmd, args, (error, stdout, stderr) => done({ code: error ? (error.code ?? 1) : 0, stdout, stderr })),
    ),
  SMALL = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEUlEQVR42mM4oaHxH4YZkDkAoS0Mi0JpVagAAAAASUVORK5CYII=",
    "base64",
  );
const onBoard = async () => {
  const { stdout, stderr } = await (windows
    ? system("powershell", [
        "-NoProfile",
        "-STA",
        "-Command",
        'Add-Type -AssemblyName PresentationCore; $i = [Windows.Clipboard]::GetImage(); if ($i) { "$($i.PixelWidth)x$($i.PixelHeight)" } else { [Windows.Clipboard]::GetText() }',
      ])
    : system("osascript", [
        "-l",
        "JavaScript",
        "-e",
        'ObjC.import("AppKit"); const b = $.NSPasteboard.generalPasteboard, d = b.dataForType("public.png"); if (d.isNil()) b.stringForType("public.utf8-plain-text").js; else { const i = $.NSBitmapImageRep.imageRepWithData(d); `${i.pixelsWide}x${i.pixelsHigh}`; }',
      ]));
  return stdout.trim() || stderr;
};

test(
  "a picture that's held goes back over the words that took its place, and not over something newer",
  REAL,
  async () => {
    const folder = tempFolder("held-picture-"),
      path = join(folder, "it.png"),
      words = `${"x".repeat(199)}😀\n“and” \\"\n😀${"y".repeat(199)}`;
    const copies = (text) => {
      const units = Array.from({ length: text.length }, (_, i) => text.charCodeAt(i)).join(",");
      return windows
        ? system("powershell", [
            "-NoProfile",
            "-STA",
            "-Command",
            `Add-Type -AssemblyName PresentationCore; [Windows.Clipboard]::SetDataObject((-join [char[]](${units})), $true)`,
          ])
        : system("osascript", [
            "-l",
            "JavaScript",
            "-e",
            `ObjC.import("AppKit"); const b = $.NSPasteboard.generalPasteboard; b.clearContents; b.setStringForType(String.fromCharCode(${units}), "public.utf8-plain-text");`,
          ]);
    };
    host.reset({ appHome: folder, window: { platform: windows ? "windows" : "macos" }, exec: system });
    try {
      writeFileSync(path, SMALL);
      for (const [now, then] of [
        [words, "3x2"],
        ["copied since", "copied since"],
      ]) {
        await copyPicture(path, windows ? "windows" : "macos");
        const held = await heldPicture();
        await copies(now);
        await held.back(words);
        assert.equal(await onBoard(), then);
      }
      assert.equal(await heldPicture(), null, "words are no picture");
    } finally {
      rmSync(folder, { recursive: true });
    }
  },
);

test("the system's own tool puts the picture on the clipboard, and says when it can't", REAL, async () => {
  host.reset({ exec: system });
  const folder = tempFolder("docs-picture-"),
    path = join(folder, "it's a “plan” $(1).png"),
    broken = join(folder, "broken.png");
  try {
    writeFileSync(path, SMALL);
    writeFileSync(broken, "no");
    await copyPicture(path, windows ? "windows" : "macos");
    assert.equal(await onBoard(), "3x2");
    await assert.rejects(copyPicture(broken, windows ? "windows" : "macos"));
  } finally {
    rmSync(folder, { recursive: true });
  }
});
