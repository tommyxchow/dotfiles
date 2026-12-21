// Copying a picture out of a doc: the button that shows on it under the pointer, the menu a right click
// opens, and how the picture gets on the clipboard. Herdr lets a mod put only words there, so the
// system's own tools do it.

import { appHome, exec, notify, window } from "herdr";
import { div } from "gpui-kit";
import { iconButton } from "./shared/buttons.js";
import { Tips } from "./shared/hover-card.js";
import { FLOAT_PAD, ROW, dress, lookOf } from "./shared/look.js";
import { Menu } from "./shared/menu.js";
import { checkOver } from "./shared/motion.js";

// Both read the file and put it there as a PNG, which keeps its see-through parts and which browsers, chat
// and office apps take. Windows also gets a plain bitmap, for older apps, and is asked to keep both once this ends.
// The path is given as numbers, since PowerShell takes several kinds of quote for the end of one.
const forWindows = (path) => `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName PresentationCore, WindowsBase
$bytes = [IO.File]::ReadAllBytes(-join [char[]](${[...path].flatMap((c) => c.split("").map((unit) => unit.charCodeAt(0))).join(",")}))
$frame = [Windows.Media.Imaging.BitmapFrame]::Create([IO.MemoryStream]::new($bytes), 'None', 'OnLoad')
$png = [Windows.Media.Imaging.PngBitmapEncoder]::new(); $png.Frames.Add($frame); $out = [IO.MemoryStream]::new(); $png.Save($out)
$data = [Windows.DataObject]::new(); $data.SetImage($frame); $data.SetData('PNG', $out, $false)
[Windows.Clipboard]::SetDataObject($data, $true)`;
const FOR_MAC = `ObjC.import("AppKit");
function run([path]) {
  const picture = $.NSBitmapImageRep.imageRepWithContentsOfFile(path);
  if (picture.isNil()) throw new Error("This isn't a picture it can read.");
  const png = picture.representationUsingTypeProperties(4, $.NSDictionary.dictionary); // 4 is PNG.
  const board = $.NSPasteboard.generalPasteboard;
  board.clearContents;
  if (!board.setDataForType(png, "public.png")) throw new Error("The clipboard didn't take it.");
}`;
export async function copyPicture(path, platform = window()?.platform) {
  const { code, stderr } = platform === "windows"
    ? await exec("powershell", ["-NoProfile", "-STA", "-Command", forWindows(path)], { timeout: 15000 })
    : await exec("osascript", ["-l", "JavaScript", "-e", FOR_MAC, path], { timeout: 15000 });
  if (code !== 0) throw new Error(stderr.trim().split("\n")[0] || `It ended with ${code}.`);
}

// An SVG is a drawing, not pixels, so only its path can be copied.
const hasPixels = (path) => /\.(?:png|jpe?g|gif|webp|bmp)$/i.test(path ?? "");
const DONE_MS = 1500; // As long as the check on Docs' other copy buttons.
const LEAST = 120; // A picture smaller than this either way is a badge or an icon, and the button would cover it.
const MENU = 150, INSET = 8; // How wide the menu is, and how far the button is from the picture's corner.

// The menu where the pointer is, which gives the keyboard back as it closes, unless something else has it by then.
class PictureMenu extends Menu {
  constructor(cx, back) { super("picture-menu", cx); this.back = back; }
  setOpen(open, cx) { const held = this.handle.is_focused(); super.setOpen(open, cx); if (open) this.handle.focus(); else if (held) this.back(); }
}

// One for each page. A picture is { id, path, file }: `path` is Herdr's own copy, which is what's on
// screen, and `file` the picture in the doc's folder. `back` gives the page the keyboard.
export class Pictures {
  constructor(cx, back) { this.menu = new PictureMenu(cx, back); this.tips = new Tips(); this.over = null; this.busy = null; this.next = null; this.done = null; this.asked = null; }

  // The page is going elsewhere. Herdr doesn't say the pointer left what goes away under it.
  leave(cx) { this.over = null; this.tips.reset(); if (this.menu.open) this.menu.setOpen(false, cx); }

  flash(id, cx) {
    const press = this.press = {};
    this.done = id; cx.notify();
    cx.spawn(async (cx) => { await cx.sleep(DONE_MS); if (this.press === press) { this.done = null; cx.notify(); } });
  }
  // The last picture or path asked for is what ends up on the clipboard, so one asked for while the system works goes after it.
  copy(picture, cx) {
    const { id, path, file } = picture;
    if (this.busy) { this.next = this.busy === id ? null : { id, run: (cx) => this.copy(picture, cx) }; cx.notify(); return; }
    this.busy = id; this.done = null; cx.notify();
    cx.spawn(async (cx) => {
      const after = () => { const next = this.next; this.busy = this.next = null; next?.run(cx); return Boolean(next); };
      try { await copyPicture(`${appHome().replace(/\\/g, "/")}/${path}`); if (!after()) this.flash(id, cx); }
      catch (e) {
        console.log(`tc-docs: can't copy ${file}: ${e?.message ?? e}`);
        if (after()) return;
        cx.write_to_clipboard(file); cx.notify();
        notify({ title: "Couldn't copy the image", body: "Its path is copied, so you can paste that.", level: "warning" });
      }
    });
  }
  copyPath(picture, cx) {
    cx.write_to_clipboard(picture.file); this.flash(picture.id, cx);
    if (this.busy) this.next = { id: null, run: (cx) => this.copyPath(picture, cx) };
  }

  // Null for one that can't be copied. It's there but dim while the system works, about a second.
  button(t, picture, radius, anchor) {
    const id = `copy-${picture.id}`, done = this.done === picture.id;
    if (!hasPixels(picture.path)) return null;
    return this.tips.tip(id, t, iconButton(id, checkOver(t, id, "mods/tc-docs/copy.svg", done), this.busy !== picture.id && this.next?.id !== picture.id, t, (cx) => { this.tips.hide(cx); cx.stop_propagation(); this.copy(picture, cx); }, null, radius), done ? "Copied" : "Copy image", anchor);
  }

  // `el` is the box a picture is drawn in, `wide` by `high`, with the button at its corner while the pointer is on it.
  frame(theme, el, picture, { wide, high }) {
    const t = dress(theme), { corner, line } = lookOf(t), { id } = picture, button = Math.min(wide, high ?? wide) >= LEAST && this.button(t, picture, corner - 1, "top_right");
    const shows = [this.over, this.busy, this.next?.id, this.done].includes(id);
    return el.relative().on_hover((over, cx) => { if (over) this.over = id; else if (this.over === id) this.over = null; cx.notify(); })
      .on_mouse_down("right", (e, cx) => this.ask(picture, e, cx))
      // A press on it isn't one on the picture, which would enlarge it.
      .when(Boolean(button), (e) => e.child(div().id(`copy-at-${id}`).absolute().top(INSET).right(INSET).rounded(corner).border_1().border_color(line).bg(t.popover).shadow_md().opacity(shows ? 1 : 0).transition("opacity", 120)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => cx.stop_propagation()).child(button)));
  }

  // A right click on a picture. The page puts the menu there with `menuAt`.
  ask(picture, e, cx) { this.asked = { picture, at: e.position }; this.tips.hide(cx); this.menu.setOpen(true, cx); }
  // `pane` is where the page is in the window, and `room` its size. Near the page's right or bottom edge it opens the other way.
  menuAt(theme, pane, room, zoom) {
    const t = dress(theme), { picture, at } = this.asked, x = (at.x - pane.x) / zoom, y = (at.y - pane.y) / zoom;
    const rows = [...(hasPixels(picture.path) ? [{ id: "picture-image", label: "Copy image", action: (cx) => this.copy(picture, cx) }] : []), { id: "picture-path", label: "Copy path", action: (cx) => this.copyPath(picture, cx) }];
    const tall = rows.length * ROW + 2 * FLOAT_PAD + 2 + lookOf(t).drop;
    return div().absolute().left(Math.max(INSET, x + MENU > room.width - INSET ? x - MENU : x)).top(Math.max(0, y + tall > room.height - INSET ? y - tall : y)).child(this.menu.list(t, rows, MENU));
  }
}
